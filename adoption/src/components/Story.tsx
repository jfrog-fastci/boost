import { useEffect, useMemo, useRef, useState } from "react";
import { useGroundcoverQuery } from "../hooks/useGroundcover";
import type { AdoptionRange } from "../api/groundcover";
import { QUERIES } from "../api/queries";

interface SingleNumberRow {
  users?: number | null;
  commands?: number | null;
  conversations?: number | null;
}

interface TokenSavingsRow {
  before_bytes?: number | null;
  after_bytes?: number | null;
}

interface CompanyEmailRow {
  email: string;
}

// Industry-standard rule of thumb (matches the boost-telemetry skill):
// 1 token ≈ 4 characters of stdout.
const CHARS_PER_TOKEN = 4;

interface StoryProps {
  range: AdoptionRange;
  rangeLabel: string;
}

// Big-text headline that summarizes the entire dashboard in one
// sentence. Numbers stream up from 0 with `react-countup` so the page
// feels alive on load and on range change.
export function Story({ range, rangeLabel }: StoryProps) {
  const usersQ = useGroundcoverQuery<SingleNumberRow>(
    "totalUsers",
    QUERIES.totalUsers,
    range,
  );
  const commandsQ = useGroundcoverQuery<SingleNumberRow>(
    "totalCommands",
    QUERIES.totalCommands,
    range,
  );
  const conversationsQ = useGroundcoverQuery<SingleNumberRow>(
    "totalConversations",
    QUERIES.totalConversations,
    range,
  );
  const tokensQ = useGroundcoverQuery<TokenSavingsRow>(
    "totalTokensSaved",
    QUERIES.totalTokensSaved,
    range,
  );
  const companiesQ = useGroundcoverQuery<CompanyEmailRow>(
    "companyEmails",
    QUERIES.companyEmails,
    range,
  );

  const numUsers = pickNumber(usersQ.data, "users");
  const numCommands = pickNumber(commandsQ.data, "commands");
  const numConversations = pickNumber(conversationsQ.data, "conversations");
  const tokensSaved = useMemo(() => {
    const row = tokensQ.data?.[0];
    if (!row) return 0;
    const before = Number(row.before_bytes) || 0;
    const after = Number(row.after_bytes) || 0;
    const saved = Math.max(0, before - after);
    return Math.round(saved / CHARS_PER_TOKEN);
  }, [tokensQ.data]);

  const numCompanies = useMemo(() => {
    if (!companiesQ.data) return 0;
    const domains = new Set<string>();
    for (const row of companiesQ.data) {
      const email = (row.email ?? "").toLowerCase();
      // Belt-and-suspenders: the gcQL query already excludes
      // gc-demo-dev-* identities, but double-check here in case an
      // older response gets served from cache while the query change
      // is rolling out.
      if (email.startsWith("gc-demo-dev-")) continue;
      const at = email.indexOf("@");
      if (at <= 0 || at === email.length - 1) continue;
      domains.add(email.slice(at + 1));
    }
    return domains.size;
  }, [companiesQ.data]);

  return (
    <section className="story-hero" aria-label="Adoption summary">
      <p className="story-text">
        Over the last {rangeLabel}, Boost has served{" "}
        <StoryNumber value={numUsers} suffix={plural(numUsers, " developer")} />{" "}
        from{" "}
        <StoryNumber
          value={numCompanies}
          suffix={plural(numCompanies, " company", " companies")}
        />
        , saved them{" "}
        <StoryNumber
          value={tokensSaved}
          suffix=" tokens"
          format={formatMillions}
        />
        , and
        wrapped <StoryNumber value={numCommands} suffix=" commands" /> across{" "}
        <StoryNumber
          value={numConversations}
          suffix={plural(numConversations, " conversation")}
        />
        .
      </p>
    </section>
  );
}

interface StoryNumberProps {
  value: number;
  suffix?: string;
  // Optional display formatter. Defaults to grouped integers
  // ("53,540,337"). Pass `formatMillions` to render large counts as
  // "53.5M" — the count-up still tweens the raw integer underneath, so
  // the formatted millions value still ticks smoothly.
  format?: (n: number) => string;
}

// Heavier-weight count-up token rendered inline inside the story text.
// Animates from the previously-shown value up to `value` over ~1.6s with
// ease-out, so the page feels alive on load and on range change.
function StoryNumber({ value, suffix, format }: StoryNumberProps) {
  const display = useCountUp(value, 1600);
  const fmt = format ?? formatInteger;
  return (
    <span className="story-number">
      {fmt(display)}
      {suffix}
    </span>
  );
}

function formatInteger(n: number): string {
  return n.toLocaleString();
}

// Renders large counts in compact-millions form: 53,540,337 → "53.5M",
// 1,200,000 → "1.2M", 950,000 → "950K". Below 10K we fall back to the
// grouped integer so small numbers stay precise.
function formatMillions(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1)}M`;
  }
  if (n >= 10_000) {
    return `${Math.round(n / 1_000)}K`;
  }
  return n.toLocaleString();
}

// requestAnimationFrame-driven count-up. We rolled this inline rather
// than depending on `react-countup` because that package ships a CJS-only
// build whose default export shape doesn't survive Vite 8's ESM interop
// (renders "Element type is invalid: got object" at runtime).
function useCountUp(target: number, durationMs: number): number {
  const [display, setDisplay] = useState(target);
  const fromRef = useRef(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (target === display) return;
    fromRef.current = display;
    const start = performance.now();
    const from = fromRef.current;
    const delta = target - from;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + delta * eased));
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
    // We deliberately key the animation only on `target` and `durationMs`;
    // re-running on every `display` tick would restart the animation on
    // each frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs]);

  return display;
}

function pickNumber(
  rows: SingleNumberRow[] | undefined,
  key: keyof SingleNumberRow,
): number {
  if (!rows || rows.length === 0) return 0;
  const v = rows[0][key];
  return v == null ? 0 : Number(v);
}

// Tiny pluralizer so the sentence still reads cleanly when a count
// happens to be 1 ("1 developer" instead of "1 developers"). Defaults to
// the English `+s` rule, but accepts an explicit plural for irregulars
// like "company" → "companies".
function plural(count: number, singular: string, plural?: string): string {
  if (count === 1) return singular;
  return plural ?? `${singular}s`;
}
