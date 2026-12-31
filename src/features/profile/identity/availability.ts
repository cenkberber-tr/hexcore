import { tk } from "@/i18n";

export const AVAILABILITY: { id: string; label: string; color: string; glow: string }[] = [
  { id: "chat", label: tk("Online"), color: "bg-[#0acb6c]", glow: "shadow-[0_0_8px_rgba(10,203,108,0.65)]" },
  { id: "away", label: tk("Away"), color: "bg-loss", glow: "shadow-[0_0_8px_rgba(209,54,57,0.65)]" },
  { id: "mobile", label: tk("Mobile"), color: "bg-grey-2", glow: "" },
  { id: "offline", label: tk("Appear offline"), color: "bg-grey-3", glow: "" },
];
