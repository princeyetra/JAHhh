import type { Metadata } from "next";
import ChallengeClient from "./challenge-client";

export const metadata: Metadata = {
  title: "Challenge a friend | JAH",
  robots: { index: false, follow: false },
};

export default function ChallengePage() {
  return <ChallengeClient />;
}
