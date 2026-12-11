import { useMemo } from "react";
import { useApp } from "../app/state";
import { search, type SearchItem } from "../search/search";
import { catInfo } from "./categories";

/** Elenco risultati riutilizzato da Cerca e dalla scelta di partenza/arrivo. */
export function SearchList({ query, onPick, requirePosition }: { query: string; onPick: (it: SearchItem) => void; requirePosition?: boolean }) {
  const { searchIndex, data } = useApp();
  const res = useMemo(() => search(searchIndex, query), [searchIndex, query]);
  return (
    <div>
      {res.notices.map((n) => (
        <p
          key={n.text}
          role={n.tone === "warn" ? "alert" : "status"}
          className={`mb-2 rounded-2xl px-4 py-3 text-[15px] ${n.tone === "warn" ? "bg-warn/15 text-ink" : "bg-black/5 text-ink-2 dark:bg-white/5"}`}
        >
          {n.tone === "warn" && <strong className="mr-1 text-warn">Attenzione:</strong>}
          {n.text}
        </p>
      ))}
      <ul className="divide-y divide-line">
        {res.items.map((it) => {
          const c = catInfo(it.category);
          const disabled = requirePosition && !it.hasPosition;
          const plat = it.category === "platform";
          return (
            <li key={it.id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPick(it)}
                className="flex min-h-14 w-full items-center gap-3 py-2 text-left disabled:opacity-50"
              >
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center text-[15px] font-bold text-white ${plat ? "rounded-md" : "rounded-full"}`}
                  style={{ background: c.color }}
                  aria-hidden
                >
                  {plat ? it.name.replace(/^Binario /, "").split(" ")[0] : c.glyph}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold">{it.name}</span>
                  <span className="block text-[13px] text-ink-2">
                    {c.label} · {data.levels[it.level].name}
                    {!it.hasPosition && <span className="text-approx"> · posizione non disponibile</span>}
                    {it.poi?.existence === "official" && <span className="text-ok"> · ufficiale</span>}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function SearchInput({ value, onChange, autoFocus, label }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; label: string }) {
  return (
    <input
      type="search"
      inputMode="search"
      enterKeyHint="search"
      autoFocus={autoFocus}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      aria-label={label}
      placeholder="Binario, bagni, bar, ascensore…"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-12 w-full rounded-2xl bg-black/5 px-4 text-[17px] outline-none focus:ring-2 focus:ring-fs dark:bg-white/10"
    />
  );
}
