import { z } from "zod";

export const calculationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("arithmetic"), expression: z.string().min(1).max(200), result: z.union([z.number().finite(), z.string().regex(/^-?\d+(?:\.\d+)?$/).transform(Number)]) }),
  z.object({
    kind: z.literal("ipv4"),
    operation: z.enum(["network-address", "broadcast-address", "subnet-mask", "wildcard-mask", "usable-hosts"]),
    address: z.string().min(7).max(15),
    prefix: z.number().int().min(0).max(32),
    result: z.union([z.string().min(1).max(40), z.number().int().nonnegative(), z.string().regex(/^\d+$/).transform(Number)]),
  }),
]);

export type Calculation = z.infer<typeof calculationSchema>;

class ArithmeticParser {
  private index = 0;
  private tokens: string[];

  constructor(expression: string) {
    const clean = expression.replace(/\s+/g, "");
    if (!clean || clean.length > 200 || !/^[\d.+*/%^()\-]+$/.test(clean)) throw new Error("Unsupported arithmetic expression.");
    this.tokens = clean.match(/\d+(?:\.\d+)?|[()+\-*/%^]/g) ?? [];
    if (this.tokens.join("") !== clean || this.tokens.length > 100) throw new Error("Unsupported arithmetic expression.");
  }

  evaluate() {
    const value = this.expression();
    if (this.index !== this.tokens.length || !Number.isFinite(value)) throw new Error("Invalid arithmetic expression.");
    return value;
  }

  private expression(): number {
    let value = this.term();
    while (this.peek() === "+" || this.peek() === "-") {
      const operator = this.take();
      const right = this.term();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }

  private term(): number {
    let value = this.power();
    while (["*", "/", "%"].includes(this.peek() ?? "")) {
      const operator = this.take();
      const right = this.power();
      if ((operator === "/" || operator === "%") && right === 0) throw new Error("Division by zero.");
      value = operator === "*" ? value * right : operator === "/" ? value / right : value % right;
    }
    return value;
  }

  private power(): number {
    const value = this.unary();
    if (this.peek() === "^") {
      this.take();
      const exponent = this.power();
      if (Math.abs(exponent) > 12) throw new Error("Exponent is too large.");
      return value ** exponent;
    }
    return value;
  }

  private unary(): number {
    if (this.peek() === "+") { this.take(); return this.unary(); }
    if (this.peek() === "-") { this.take(); return -this.unary(); }
    if (this.peek() === "(") {
      this.take();
      const value = this.expression();
      if (this.take() !== ")") throw new Error("Unclosed arithmetic expression.");
      return value;
    }
    const token = this.take();
    if (!/^\d+(?:\.\d+)?$/.test(token)) throw new Error("Expected a number.");
    const value = Number(token);
    if (!Number.isFinite(value) || value > 1e15) throw new Error("Number is outside the supported range.");
    return value;
  }

  private peek() { return this.tokens[this.index]; }
  private take() {
    const value = this.tokens[this.index];
    this.index += 1;
    return value;
  }
}

function ipv4ToInteger(address: string) {
  const parts = address.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) throw new Error("Invalid IPv4 address.");
  return parts.reduce((value, part) => (value * 256 + Number(part)) >>> 0, 0) >>> 0;
}

function integerToIpv4(value: number) {
  return [24, 16, 8, 0].map((shift) => String((value >>> shift) & 255)).join(".");
}

function ipv4Result(calculation: Extract<Calculation, { kind: "ipv4" }>): string | number {
  const address = ipv4ToInteger(calculation.address);
  const mask = calculation.prefix === 0 ? 0 : (0xffffffff << (32 - calculation.prefix)) >>> 0;
  const network = (address & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  switch (calculation.operation) {
    case "network-address": return integerToIpv4(network);
    case "broadcast-address": return integerToIpv4(broadcast);
    case "subnet-mask": return integerToIpv4(mask);
    case "wildcard-mask": return integerToIpv4(~mask >>> 0);
    case "usable-hosts": return calculation.prefix === 32 ? 1 : calculation.prefix === 31 ? 2 : Math.max(0, 2 ** (32 - calculation.prefix) - 2);
  }
}

function equivalentNumber(expected: number, actual: number) {
  return Math.abs(expected - actual) <= Math.max(1e-8, Math.abs(expected) * 1e-9);
}

export function validateCalculation(calculation: Calculation) {
  const actual = calculation.kind === "arithmetic"
    ? new ArithmeticParser(calculation.expression).evaluate()
    : ipv4Result(calculation);
  const correct = typeof actual === "number" && typeof calculation.result === "number"
    ? equivalentNumber(actual, calculation.result)
    : String(actual).toLowerCase() === String(calculation.result).toLowerCase();
  if (!correct) throw new Error("The AI supplied a calculation that does not match the independently computed result.");
  return actual;
}

export function validateQuestionCalculations(questions: Array<{ question: string; answer: string; calculation?: Calculation | null }>) {
  for (const item of questions) {
    const expectsCalculation = /\b(?:calculate|compute|cidr|subnet mask|broadcast address|network address|wildcard mask|how many (?:usable )?hosts|how many (?:addresses|subnets))\b/i.test(item.question)
      || /\b\d{1,3}(?:\.\d{1,3}){3}\s*\/\s*(?:[0-9]|[12]\d|3[0-2])\b/.test(item.question);
    if (!item.calculation) {
      if (expectsCalculation) throw new Error("JAH could not attach a checkable calculation to a numerical question. Try building the set again.");
      continue;
    }
    const result = validateCalculation(item.calculation);
    const normalizedAnswer = item.answer.replace(/,/g, "").toLowerCase();
    const answerIncludesResult = typeof result === "number"
      ? new RegExp(`(?:^|\\D)${String(result).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|\\D)`).test(normalizedAnswer)
      : normalizedAnswer.includes(result.toLowerCase());
    if (!answerIncludesResult) throw new Error("The marking key does not include the independently checked calculation result.");
  }
}
