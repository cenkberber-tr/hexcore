import { ExternalLink } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { buildLinks, profileLinks, type ChampionRef, type ExternalLink as Link, type PlayerRef, type ServiceId } from "@/lib/external";

/** A row of buttons to stats sites. `compact` uses short labels and small text links. */
export function ExternalLinks({ links, compact = false, className = "" }: { links: Link[]; compact?: boolean; className?: string }) {
  if (compact) {
    return (
      <span className={`flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 ${className}`}>
        {links.map((l) => (
          <button key={l.id} className="text-[11px] text-grey-2 hover:text-gold-1" title={l.label} onClick={() => void openUrl(l.url)}>
            {l.short} <ExternalLink size={10} className="inline" />
          </button>
        ))}
      </span>
    );
  }
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {links.map((l) => (
        <button key={l.id} className="lol-btn-ghost lol-btn-sm" onClick={() => void openUrl(l.url)}>
          {l.label} <ExternalLink size={11} />
        </button>
      ))}
    </div>
  );
}

/** Every stats site's profile page for a Riot ID. */
export function ProfileLinks({ compact, className, only, ...player }: PlayerRef & { compact?: boolean; className?: string; only?: ServiceId[] }) {
  const links = only ? profileLinks(player).filter((l) => only.includes(l.id)) : profileLinks(player);
  return <ExternalLinks links={links} compact={compact} className={className} />;
}

/** Every stats site's build guide for a champion. */
export function BuildLinks({ champion, compact, className }: { champion: ChampionRef; compact?: boolean; className?: string }) {
  return <ExternalLinks links={buildLinks(champion)} compact={compact} className={className} />;
}
