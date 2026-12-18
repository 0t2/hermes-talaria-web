import React, { useState } from "./react";
import type { ModelOptions, ProviderOption } from "./api";
import { Icon } from "./Icon";
import { Skeleton } from "./Skeleton";
import { t } from "./strings";

/** The chat and profile pickers share the catalog, but apply the choice in different scopes. */
export function ModelCatalog({ options, current, model, error, disabled, onPick, children }: {
  options: ModelOptions | null;
  current?: ProviderOption;
  model?: string;
  error?: string | null;
  disabled?: boolean;
  onPick: (slug: string, name: string, selected: boolean) => void;
  children?: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const filter = search.trim().toLowerCase();
  const providers = (options?.providers ?? [])
    .map(p => ({ provider: p, names: !filter || (p.name + " " + p.slug).toLowerCase().includes(filter)
      ? p.models : p.models.filter(name => name.toLowerCase().includes(filter)) }))
    .filter(group => group.names.length)
    .sort((a, b) => Number(b.provider === current) - Number(a.provider === current));

  return (
    <>
      <div className="tl-popover-section">
        {children}
        <input type="search" className="tl-field" value={search} autoFocus={!window.matchMedia("(pointer: coarse)").matches}
          aria-label={t.findModel} placeholder={t.findModel} onChange={e => setSearch(e.target.value)} />
      </div>
      <div className="tl-model-list" key={filter}>
        {error && <div className="tl-note tl-error" role="alert">{error}</div>}
        {!options && !error && <Skeleton />}
        {options && !providers.length && <div className="tl-note" role="status">{t.noResults}</div>}
        {providers.map(({ provider, names }) => {
          const shown = !!filter || (expanded ?? current?.slug) === provider.slug;
          return (
            <div key={provider.slug} className="tl-provider">
              <button className="tl-provider-head" aria-expanded={shown} disabled={!!filter}
                onClick={() => setExpanded(shown ? "" : provider.slug)}>
                <span>{provider.name || provider.slug}</span>
                {!filter && <Icon name={shown ? "caret-down" : "caret-right"} className="tl-chevron" />}
              </button>
              {shown && names.map(name => {
                const on = name === model && provider === current;
                return (
                  <button key={name} aria-pressed={on} disabled={disabled}
                    className={on ? "tl-model tl-model-on" : "tl-model"}
                    onClick={() => onPick(provider.slug, name, on)}>
                    {name}
                    {on && <Icon name="check" className="tl-check" />}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}
