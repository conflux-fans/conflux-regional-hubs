import type { Metadata } from "next";
import { DemoManager } from "./demo-manager";

export const metadata: Metadata = {
  title: "Manager Demo",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return <DemoManager />;
}
