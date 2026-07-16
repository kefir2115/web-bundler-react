import { Portal } from "@components/providers/ElementProvider";
import type { ReactNode } from "react";

interface HeadProps {
  children: ReactNode;
}

export function Head({ children }: HeadProps) {
  return <Portal name="head">{children}</Portal>;
}
