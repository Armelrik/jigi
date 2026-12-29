import { useId } from "react";
import { readAvatar } from "@/domain/avatar";
import { cn } from "@/lib/cn";

/** [peau, ombre] */
export const SKINS = [["#4A2C1D", "#38200F"], ["#6B4023", "#54301A"], ["#8D5633", "#734326"], ["#B57A4A", "#99623A"], ["#D9A47A", "#BF875C"], ["#F1C9A8", "#D9A682"]] as const;
/** [teinte, foncé, clair] pour la tenue et le foulard. */
export const COLORS = [["#2D6BFF", "#1B47B8", "#9DBBFF"], ["#00B377", "#00784F", "#8CEBC7"], ["#F2A61D", "#B87408", "#FFE1A3"], ["#DC3F4D", "#9C2330", "#FFB3B9"], ["#8B46D8", "#5F2A9C", "#D8B8FA"], ["#E8703A", "#AB4617", "#FFC9AC"], ["#263352", "#141C31", "#8A9ABF"], ["#EDEFF5", "#C3CADB", "#7A88A8"]] as const;
const HAIR = "#1A1312", HAIR2 = "#332624";

function Behind({ hair, c }: { hair: number; c: readonly [string, string, string] }) {
  if (hair === 2) return <path d="M100 18c-42 0-62 28-60 60 1 25 15 41 27 45h66c12-4 26-20 27-45 2-32-18-60-60-60Z" fill={HAIR} />;
  if (hair === 3) return <g fill={HAIR}><path d="M60 80c-6 26-8 60-8 92h20l6-70Zm80 0c6 26 8 60 8 92h-20l-6-70Z" />{[56, 66, 134, 144].map((x) => <g key={x} stroke={HAIR2} strokeWidth="1.6" fill="none"><path d={`M${x} 98v74`} strokeDasharray="4 4" /></g>)}</g>;
  if (hair === 7) return <path d="M100 32c-34 0-50 24-50 56 0 30-8 58-16 78 40 22 92 22 132 0-8-20-16-48-16-78 0-32-16-56-50-56Z" fill={c[1]} />;
  if (hair === 8) return <g stroke={HAIR} strokeWidth="9" strokeLinecap="round" fill="none"><path d="M62 74c-10 16-8 34-12 52M66 70c-8 24-4 44-6 66M138 74c10 16 8 34 12 52M134 70c8 24 4 44 6 66" /></g>;
  if (hair === 9) return <path d="M60 78c-8 24-6 44-2 60 10 6 20 6 26 2V84h32v56c6 4 16 4 26-2 4-16 6-36-2-60Z" fill={HAIR} />;
  return null;
}
function Front({ hair, c }: { hair: number; c: readonly [string, string, string] }) {
  switch (hair) {
    case 1: return <path d="M63 84c-3-30 12-45 37-45s40 15 37 45c-3-12-5-18-9-22-9-5-47-5-56 0-4 4-6 10-9 22Z" fill={HAIR} />;
    case 2: return <path d="M62 82c0-20 10-26 20-26 12-6 26-6 36 0 10 0 20 6 20 26 10-30-8-52-38-52S52 52 62 82Z" fill={HAIR} />;
    case 3: return <g><path d="M61 88c-3-32 12-50 39-50s42 18 39 50c-5-18-16-28-39-30-23 2-34 12-39 30Z" fill={HAIR} /><path d="M100 39v19M88 41l-4 19M112 41l4 19M76 47l-7 20M124 47l7 20" stroke={HAIR2} strokeWidth="1.8" fill="none" /></g>;
    case 4: return <g fill={HAIR}><circle cx="100" cy="28" r="17" /><path d="M62 84c-3-29 12-44 38-44s41 15 38 44c-4-16-14-25-38-27-24 2-34 11-38 27Z" /><path d="M88 38h24" stroke={c[0]} strokeWidth="4" strokeLinecap="round" /></g>;
    case 5: return <g><path d="M60 76c-6-34 14-54 42-54 30 0 44 22 38 54-10-12-24-17-40-17s-30 5-40 17Z" fill={c[0]} /><path d="M118 28c10-16 30-12 27 1-2 9-14 11-23 8Z" fill={c[0]} /><path d="M118 30c14-2 26 6 21 15-5 8-16 2-22-6Z" fill={c[1]} /><path d="M61 66c14-18 36-26 62-26M66 52c12-14 28-20 46-21" stroke={c[2]} strokeWidth="3" fill="none" strokeLinecap="round" /></g>;
    case 6: return <g><path d="M64 66c0-22 8-34 36-34s36 12 36 34c-20-8-52-8-72 0Z" fill={c[0]} /><path d="M64 66c20-8 52-8 72 0l-1-9c-20-8-50-8-70 0Z" fill={c[1]} /><path d="m72 58 5-5 5 5 5-5 6 5 7-5 7 5 6-5 5 5 5-5 5 5" stroke={c[2]} strokeWidth="2" fill="none" strokeLinejoin="round" /></g>;
    case 7: return <g><path fillRule="evenodd" d="M100 32c-34 0-48 24-48 56 0 34 14 60 48 66 34-6 48-32 48-66 0-32-14-56-48-56Zm0 26c22 0 34 12 34 34 0 25-14 43-34 43S66 117 66 92c0-22 12-34 34-34Z" fill={c[0]} /><path d="M66 140c18 16 50 18 72 4" stroke={c[1]} strokeWidth="3" fill="none" strokeLinecap="round" /></g>;
    case 8: return <g><path d="M61 82c-2-28 12-44 39-44s41 16 39 44c-5-14-15-22-39-24-24 2-34 10-39 24Z" fill={HAIR} /><path d="M80 44c-6 8-10 14-12 24M94 40c-3 6-5 12-6 19M108 40c3 6 5 12 6 19M121 44c6 8 10 14 12 24" stroke={HAIR2} strokeWidth="2.4" fill="none" strokeLinecap="round" /></g>;
    case 9: return <path d="M60 92c-5-34 10-54 40-54s45 20 40 54c-4-14-8-20-12-23-14 2-34-2-44-12-4 12-14 20-24 35Z" fill={HAIR} />;
    default: return <path d="M64 80c1-23 13-35 36-35s35 12 36 35c-4-12-13-18-36-18s-32 6-36 18Z" fill={HAIR} opacity=".3" />;
  }
}
function Outfit({ outfit, c, skin }: { outfit: number; c: readonly [string, string, string]; skin: string }) {
  const body = <path d="M16 204c0-36 26-50 56-55 8 10 48 10 56 0 30 5 56 19 56 55Z" fill={c[0]} />;
  switch (outfit) {
    // Chemise, boubou brodé, pagne tissé, veste.
    case 1: return <g>{body}<path d="M100 164v40" stroke={c[1]} strokeWidth="2" /><path d="m74 147 26 19-16 12-16-28ZM126 147l-26 19 16 12 16-28Z" fill={c[2]} /></g>;
    case 2: return <g>{body}<path d="M80 149c4 26 12 40 20 48 8-8 16-22 20-48-10 7-30 7-40 0Z" fill={c[2]} /><path d="M86 151c3 20 8 30 14 38 6-8 11-18 14-38-8 4-20 4-28 0Z" fill={skin} /><path d="M72 152c4 30 16 46 28 52 12-6 24-22 28-52" stroke={c[2]} strokeWidth="2.5" strokeDasharray="1 5" strokeLinecap="round" fill="none" /></g>;
    case 3: return <g>{body}<g stroke={c[2]} strokeWidth="3" fill="none">{[40, 62, 84, 106, 128, 150].map((x, i) => <path key={x} d={`m${x} ${i % 2 ? 176 : 182} 10 -9 10 9 -10 9Z`} />)}</g>{[50, 94, 138].map((x) => <circle key={x} cx={x} cy="182" r="2.6" fill={c[1]} />)}<path d="M72 149c8 12 48 12 56 0" stroke={c[1]} strokeWidth="5" fill="none" strokeLinecap="round" /></g>;
    case 4: return <g><path d="M74 149c8 9 44 9 52 0l-10 55H84Z" fill="#fff" /><path d="M16 204c0-36 26-50 56-55l24 55Zm168 0c0-36-26-50-56-55l-24 55Z" fill={c[0]} /><path d="m72 149-10 16 10 6-4 6 26 27Zm56 0 10 16-10 6 4 6-26 27Z" fill={c[1]} /></g>;
    default: return <g>{body}<path d="M72 149c8 14 48 14 56 0" stroke={c[1]} strokeWidth="5" fill="none" strokeLinecap="round" /></g>;
  }
}

/** Dessin vectoriel, calculé par chaque appareil. La bouche bouge quand la personne parle. */
export function AvatarLook({ code, speaking = false, className, plain, size }: { code: string; speaking?: boolean; className?: string; /** Sans animation, pour les choix. */ plain?: boolean; size?: number }) {
  const a = readAvatar(code), id = useId(); if (!a) return null;
  const [skin, shade] = SKINS[a.skin]!, c = COLORS[a.color]!, glasses = a.face === 1 || a.face === 3 || a.face === 5, beard = (a.face === 2 || a.face === 3) && a.hair !== 7, rings = (a.face === 4 || a.face === 5) && a.hair !== 7, ink = a.skin < 2 ? "#120A07" : "#24140D", lips = a.skin < 3 ? "#7B2E2B" : "#A8453F";
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} aria-hidden data-avatar={code} data-speaking={speaking || undefined} className={cn("avatar-look", !plain && "is-live", className)}>
      <clipPath id={id}><circle cx="100" cy="100" r="100" /></clipPath>
      <g clipPath={`url(#${id})`}><rect width="200" height="200" fill={c[2]} /><circle cx="150" cy="40" r="70" fill="#fff" opacity=".22" />
        <g className="avatar-body"><Behind hair={a.hair} c={c} />
          {a.hair !== 7 && <path d="M84 118h32v30c0 12-32 12-32 0Z" fill={shade} />}{a.hair !== 7 && <Outfit outfit={a.outfit} c={c} skin={shade} />}{a.hair === 7 && <path d="M16 204c0-40 30-58 84-58s84 18 84 58Z" fill={c[0]} />}
          <g className="avatar-head">{a.hair !== 7 && <><circle cx="63" cy="94" r="9" fill={shade} /><circle cx="137" cy="94" r="9" fill={shade} /></>}
            <path d="M100 44c-25 0-37 17-37 42 0 30 16 51 37 51s37-21 37-51c0-25-12-42-37-42Z" fill={skin} />
            {beard && <path d="M64 96c2 30 16 47 36 47s34-17 36-47c-4 12-9 17-16 18-10-5-30-5-40 0-7-1-12-6-16-18Z" fill={HAIR} />}
            {beard && <path d="M88 118c0-6 24-6 24 0 0 8-24 8-24 0Z" fill={skin} />}
            <g className="avatar-eyes"><ellipse cx="85" cy="90" rx="6.5" ry="5.4" fill="#fff" /><ellipse cx="115" cy="90" rx="6.5" ry="5.4" fill="#fff" /><circle cx="85.6" cy="90.4" r="4" fill={ink} /><circle cx="114.4" cy="90.4" r="4" fill={ink} /><circle cx="87" cy="88.8" r="1.3" fill="#fff" /><circle cx="115.8" cy="88.8" r="1.3" fill="#fff" /></g>
            <path d="M77 79c4-4 11-4 15-1M123 79c-4-4-11-4-15-1" stroke={a.skin > 4 ? HAIR2 : HAIR} strokeWidth="3" strokeLinecap="round" fill="none" />
            <path d="M94 104c3 4 9 4 12 0" stroke={shade} strokeWidth="3.4" strokeLinecap="round" fill="none" />
            <g className="avatar-smile"><path d="M88 116c6 8 18 8 24 0" stroke={lips} strokeWidth="3.6" strokeLinecap="round" fill="none" /></g>
            <g className="avatar-talk"><path d="M88 114c5-3 19-3 24 0 0 14-24 14-24 0Z" fill="#4A1518" /><path d="M91 114.5c4-1.6 14-1.6 18 0-3 3-15 3-18 0Z" fill="#fff" /></g>
            <Front hair={a.hair} c={c} />
            {glasses && <g stroke={a.skin < 2 ? "#E9C46A" : "#20160F"} strokeWidth="2.8" fill="#fff" fillOpacity=".14"><rect x="72" y="81" width="24" height="19" rx="8" /><rect x="104" y="81" width="24" height="19" rx="8" /><path d="M96 89c2-2 6-2 8 0M72 88l-8-2M128 88l8-2" fill="none" /></g>}
            {rings && <g fill="none" stroke="#E9C46A" strokeWidth="2.6"><circle cx="62" cy="109" r="6" /><circle cx="138" cy="109" r="6" /></g>}</g></g></g>
    </svg>
  );
}
