import { Logo } from "@/components/logo";
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(360px,5fr)_7fr]">
      <aside className="hidden flex-col justify-between bg-navy-900 p-10 text-white lg:flex">
        <Logo onDark />
        <div><p className="font-display text-3xl font-bold leading-tight">Communiquer.<br />Collaborer.<br />Avancer ensemble.</p><p className="mt-4 max-w-sm text-slate-300">Messages et réunions de votre équipe, pensés pour rester utilisables quand le réseau est faible.</p></div>
        <p className="text-sm text-slate-400">Part of the Kudi ecosystem</p>
      </aside>
      <main className="grid place-items-center bg-canvas px-5 py-10"><div className="w-full max-w-sm"><div className="mb-8 lg:hidden"><Logo /></div>{children}</div></main>
    </div>
  );
}
