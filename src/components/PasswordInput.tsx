// A password box: the eye shows what was typed, and Caps Lock being on is said under the box
// while it is in use.
import { useState, type InputHTMLAttributes } from "react";
import { ArrowBigUpDash, Eye, EyeOff } from "lucide-react";
import { Collapse } from "@/components/motion";
import { useCapsLock } from "@/hooks/useCapsLock";
import { t } from "@/i18n";

export function PasswordInput({ className = "", onFocus, onBlur, ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = useState(false);
  const [focused, setFocused] = useState(false);
  const caps = useCapsLock();
  const Icon = show ? EyeOff : Eye;
  const label = show ? t("Hide password") : t("Show password");
  return (
    <div>
      <div className="relative">
        <input
          {...input}
          type={show ? "text" : "password"}
          spellCheck={false}
          autoCapitalize="off"
          className={`${className} !pr-[34px]`}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
        />
        <button
          type="button"
          // Typing goes on where it was.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShow((s) => !s)}
          aria-label={label}
          aria-pressed={show}
          title={label}
          className="absolute right-0 top-0 flex h-full w-[34px] items-center justify-center text-[#a09b8c] transition-colors duration-150 hover:text-gold-1"
        >
          <Icon size={15} strokeWidth={1.75} />
        </button>
      </div>
      <Collapse open={focused && caps}>
        <div role="status" className="flex items-center gap-[5px] pt-[5px] text-[12px] leading-[16px] text-[#fabe0a]">
          <ArrowBigUpDash size={14} strokeWidth={1.75} className="shrink-0" />
          {t("Caps Lock is on")}
        </div>
      </Collapse>
    </div>
  );
}
