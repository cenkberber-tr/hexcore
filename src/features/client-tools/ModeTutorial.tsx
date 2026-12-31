// The client's guide to a game mode, behind the "?" beside the queue's name: one page with the mode's
// own background and its cards side by side (rcp-fe-lol-parties, game-mode-one-page-tutorial, long cards).
import { Modal } from "@/components/Modal";
import { XButton } from "@/components/XButton";
import { t } from "@/i18n";
import { lcuAssetUrl } from "@/lib/assets";

export interface TutorialCard {
  header: string;
  description: string;
  footer?: string;
  imagePath: string;
}

export interface Tutorial {
  title: string;
  subtitle?: string;
  icon?: string;
  background?: string;
  cards: TutorialCard[];
}

const art = (path: string | undefined) => (path ? `url("${lcuAssetUrl(`/${path.replace(/^\//, "")}`)}")` : undefined);

export function ModeTutorial({ guide, open, onClose }: { guide: Tutorial; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} label={guide.title} className="relative w-[901px] max-w-[calc(100vw-32px)]">
      <div className="flex flex-col items-center bg-hex-black bg-cover bg-center px-[25px] pb-[60px] pt-[20px]" style={{ backgroundImage: art(guide.background) }}>
        {guide.icon && <span aria-hidden className="mb-[2px] h-[36px] w-[36px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: art(guide.icon) }} />}
        <h2 className="pb-[10px] text-center font-display text-[30px] font-bold leading-[32px] tracking-[0.05em] text-gold-1">{guide.title}</h2>
        {guide.subtitle && <p className="text-center text-[14px] leading-[20px] tracking-[0.025em] text-grey-1">{guide.subtitle}</p>}
        <div className="mt-[20px] flex gap-[12px]">
          {guide.cards.map((c, i) => (
            <div key={i} className="relative h-[320px] w-[275px] bg-hex-black bg-cover bg-center" style={{ backgroundImage: art(c.imagePath) }}>
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-[160px] bg-[linear-gradient(rgb(var(--hex-black)/0),rgb(var(--hex-black)/.9)_40%,rgb(var(--hex-black)))]" />
              <h3 className="absolute inset-x-0 bottom-[100px] px-[10px] text-center font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{c.header}</h3>
              <p className="absolute inset-x-0 top-[225px] px-[10px] text-center text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">{c.description}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="absolute right-[8px] top-[8px]">
        <XButton label={t("Close")} size={24} onClick={onClose} />
      </div>
      <button type="button" onClick={onClose} className="lol-btn absolute bottom-[12px] left-1/2 h-[32px] min-w-[178px] -translate-x-1/2">
        {t("Let's get started")}
      </button>
    </Modal>
  );
}
