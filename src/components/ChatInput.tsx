// The text box of every chat, with the client's keys: Enter sends, Shift+Enter starts a new line
// (its chat-input element). It grows with what is written up to `className`'s max height, then scrolls.
import { forwardRef, type KeyboardEvent, type TextareaHTMLAttributes } from "react";

interface Props extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> {
  value: string;
  onText: (text: string) => void;
  onSend: () => void;
  onEscape?: () => void;
  /** The box: its frame, font, line height and smallest and largest height. */
  className: string;
  /** Padding round the text, the same for what is typed and what measures it. */
  pad: string;
  /** Only the typing area (a frame that changes on focus). */
  inputClassName?: string;
}

export const ChatInput = forwardRef<HTMLTextAreaElement, Props>(function ChatInput({ value, onText, onSend, onEscape, className, pad, inputClassName = "", ...rest }, ref) {
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      onSend();
    } else if (e.key === "Escape") onEscape?.();
  }
  return (
    <div className={`overflow-hidden ${className}`}>
      {/* Gives the box its height, so it grows with what is written. */}
      <div aria-hidden className={`invisible whitespace-pre-wrap break-words border border-transparent ${pad}`}>
        {value}
        <br />
      </div>
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={onKeyDown}
        {...rest}
        className={`absolute inset-0 h-full w-full resize-none break-words border border-transparent bg-transparent text-inherit outline-none placeholder:text-[#5b5a56] [&::-webkit-scrollbar]:w-0 ${pad} ${inputClassName}`}
      />
    </div>
  );
});
