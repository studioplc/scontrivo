import { NativeSelect } from "@/components/ui/input";
import { COUNTRIES, TIMEZONES } from "@/lib/geo";

/** Country picker storing the ISO 3166-1 alpha-2 code, labelled "France (FR)". */
export function CountrySelect({ name, defaultValue, allowEmpty = true }: { name: string; defaultValue?: string | null; allowEmpty?: boolean }) {
  const v = defaultValue?.toUpperCase() ?? "";
  const known = !v || COUNTRIES.some(([c]) => c === v);
  return (
    <NativeSelect name={name} defaultValue={v}>
      {allowEmpty && <option value="">— Non renseigné —</option>}
      {!known && <option value={v}>{v}</option>}
      {COUNTRIES.map(([code, label]) => <option key={code} value={code}>{label} ({code})</option>)}
    </NativeSelect>
  );
}

/** IANA time zone picker (e.g. "Europe/Paris"). */
export function TimezoneSelect({ name, defaultValue }: { name: string; defaultValue?: string | null }) {
  const v = defaultValue ?? "UTC";
  const list = TIMEZONES.includes(v) ? TIMEZONES : [v, ...TIMEZONES];
  return (
    <NativeSelect name={name} defaultValue={v}>
      {list.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
    </NativeSelect>
  );
}
