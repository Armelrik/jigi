import { useId } from "react";
/** Logo provisoire redessiné d'après la maquette ; à remplacer par le fichier vectoriel d'origine. */
export function Bubble({ className }: { className?: string }) {
  // Un identifiant par logo : partagé, le dégradé disparaît quand le premier logo de la page est masqué (téléphone).
  const id = `b${useId().replace(/\W/g, "")}`;
  return (
    <svg viewBox="0 0 48 44" className={className} aria-hidden>
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#38a4ff" /><stop offset="1" stopColor="#1f56e0" /></linearGradient></defs>
      <path d="M7 8C4 13 3 21 5 29" fill="none" stroke="#00c781" strokeWidth="4" strokeLinecap="round" />
      <path d="M18 3h18a10 10 0 0 1 10 10v10a10 10 0 0 1-10 10H24l-9 8v-9a10 10 0 0 1-7-9V13A10 10 0 0 1 18 3Z" fill={`url(#${id})`} />
      <rect x="15" y="11.5" width="15" height="13" rx="3.5" fill="#fff" /><path d="m31.500 16.500 6-3.700v10.400l-6-3.700Z" fill="#fff" />
    </svg>
  );
}
export function Logo({ onDark }: { onDark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1" role="img" aria-label="Jigi">
      <Bubble className="h-9" />
      <span className="relative">
        <span className={`font-display text-[28px] font-extrabold italic leading-none tracking-tight ${onDark ? "text-white" : "text-ink"}`}>Jigi</span>
        <svg viewBox="0 0 60 8" className="absolute -bottom-2 left-0 w-full" aria-hidden><path d="M2 6C18 1 38 7 58 1" fill="none" stroke="#00c781" strokeWidth="3" strokeLinecap="round" /></svg>
        <svg viewBox="0 0 12 12" className="absolute -right-3 -top-1 h-3" aria-hidden><path d="M1 6 3 1M5 8l5-4M6 11h5" stroke="#ffc53d" strokeWidth="2" strokeLinecap="round" /></svg>
      </span>
    </span>
  );
}
