import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { CalendarDays, Check, ClipboardCheck, Download, FileAudio, Globe, Lock, MessageCircle, MonitorUp, Smartphone, Wifi } from "lucide-react";
import { LangSwitch } from "@/components/auth/lang";
import { Logo } from "@/components/logo";
import { ANDROID } from "@/domain/app";
import { PLANS, PRICES } from "@/domain/plans";
import { fileSize } from "@/domain/files";
import { appUrl, kudiConfig } from "@/server/env";
import { i18n } from "@/server/i18n";
import agenda from "../../../public/presentation/agenda.webp";
import report from "../../../public/presentation/compte-rendu.webp";
import daily from "../../../public/presentation/daily.webp";
import messages from "../../../public/presentation/messages.webp";
import meeting from "../../../public/presentation/reunion.webp";
import phone from "../../../public/presentation/telephone.webp";

const CONTACT = "contact@erpkudi.com";
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await i18n(), title = t("Jigi : messages et réunions pour votre entreprise"), description = t("Messages, réunions vidéo, comptes rendus et suivi d'équipe, pensés pour rester utilisables quand le réseau est faible.");
  return { metadataBase: new URL(appUrl()), title: { absolute: title }, description, alternates: { canonical: "/presentation" }, robots: appUrl() === "https://jigi.erpkudi.com" ? { index: true, follow: true } : { index: false, follow: false }, openGraph: { title, description, type: "website", images: [messages.src] } };
}

const Shot = ({ src, alt, first }: { src: StaticImageData; alt: string; first?: boolean }) => <Image src={src} alt={alt} priority={first} sizes="(min-width: 1024px) 720px, 94vw" className="h-auto w-full rounded-xl border border-line shadow-xl shadow-navy-900/10" />;

export default async function Presentation() {
  const { t, locale, lang } = await i18n(), money = (n: number) => n.toLocaleString(locale).replace(/\u202f/g, "\u00a0"), free = PLANS.FREE, team = PLANS.TEAM, kudi = !!kudiConfig();
  const features = [
    { icon: MonitorUp, title: t("Des réunions simples, même avec vos clients"), text: t("Un lien suffit : vos invités entrent sans créer de compte, après votre accord. Partagez votre écran avec le son, levez la main, discutez pendant l'appel."), src: meeting, alt: t("Réunion Jigi avec un écran partagé, quatre participants et la discussion ouverte") },
    { icon: FileAudio, title: t("Le compte rendu se prépare tout seul"), text: t("Enregistrez le son seul ou la vidéo. Jigi écrit la transcription, puis propose un résumé, les décisions et les actions. Vous relisez avant de partager."), src: report, alt: t("Compte rendu d'une réunion : résumé, décisions, questions et actions avec leur horaire") },
    { icon: ClipboardCheck, title: t("Le point d'équipe, sans réunion de plus"), text: t("Chaque matin, chacun répond à trois questions, à l'écrit ou à la voix, à son heure. Les blocages se voient tout de suite et les actions sont suivies."), src: daily, alt: t("Daily en mode sombre : réponses de l'équipe et actions à faire") },
    { icon: CalendarDays, title: t("Votre semaine en un coup d'œil"), text: t("Planifiez une réunion ou répétez-la chaque semaine. Vos collègues répondent en un geste et chacun reçoit un rappel."), src: agenda, alt: t("Agenda de la semaine avec les réunions prévues") },
  ];
  const offers = [
    { name: t("Gratuit"), price: "0", unit: t("FCFA"), note: t("Pour essayer à quelques-uns"), points: [t`${free.members!} utilisateurs`, t`Réunions de ${free.maxDuration} minutes, jusqu'à ${free.room} personnes`, t`${free.minutes!} minutes de réunion par mois, comptées par participant`, t`${fileSize(free.storage!, lang)} de fichiers`, t("Messages, Daily et agenda")], cta: t("Créer un espace gratuit"), href: "/inscription" },
    { name: t("Entreprise"), price: money(PRICES.company), unit: t("FCFA HT par mois"), note: t`${PRICES.companyUsers} utilisateurs compris, puis ${money(PRICES.extraUser)} FCFA par utilisateur en plus`, points: [t`Réunions de ${team.maxDuration / 60} heures, jusqu'à ${team.room} personnes`, t`${money(team.minutes!)} minutes de réunion par mois, comptées par participant`, t`${team.recording!} minutes d'enregistrement par mois`, t("Transcription et compte rendu"), t`${fileSize(team.storage!, lang)} de fichiers`], cta: t("Demander l'offre Entreprise"), href: "/offre", main: true },
    { name: t("Avec Kudi"), price: money(PRICES.kudiOption), unit: t("FCFA HT par mois"), note: t("Option de Kudi Business et Kudi Agency, comprise dans Kudi Premium et Kudi Enterprise"), points: [t("Autant d'utilisateurs que votre offre Kudi"), t("Les mêmes fonctions que l'offre Entreprise"), t("Une seule facture, avec votre abonnement Kudi"), kudi ? t("Connexion avec votre compte Kudi") : t("Connexion avec votre compte Kudi : ouverture prochaine")], cta: t("Demander l'option"), href: "/offre?besoin=kudi" },
  ];
  const wrap = "mx-auto max-w-6xl px-5 md:px-8", h2 = "font-display text-3xl font-bold leading-tight md:text-4xl";
  return (
    <div className="overflow-x-clip bg-canvas text-ink">
      <header className="bg-navy-900 text-white"><div className={`${wrap} flex items-center gap-2 py-4 md:gap-6`}><Logo onDark /><nav className="ml-auto hidden gap-6 text-sm font-medium md:flex"><a className="hover:underline" href="#fonctions">{t("Fonctions")}</a><a className="hover:underline" href="#tarifs">{t("Tarifs")}</a></nav><Link href="/connexion" className="ml-auto rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-white/10 md:ml-0">{t("Se connecter")}</Link><Link href="/inscription" className="btn-primary hidden sm:inline-flex">{t("Créer un espace")}</Link></div></header>
      <main>
        <section className="bg-navy-900 text-white"><div className={`${wrap} pt-12 md:pt-20`}>
          <h1 className="max-w-4xl font-display text-4xl font-bold leading-[1.1] md:text-6xl">{t("Vos messages et vos réunions, même quand le réseau est faible")}</h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-300">{t("Jigi réunit les échanges, les appels vidéo et le suivi de votre équipe au même endroit, sur ordinateur et sur téléphone.")}</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link href="/inscription" className="btn-primary px-6 py-3.5 text-base">{t("Créer un espace gratuit")}</Link><a href="#tarifs" className="btn border border-white/25 px-6 py-3.5 text-base hover:bg-white/10">{t("Voir les tarifs")}</a><a href="/telecharger/android" className="btn border border-white/25 px-6 py-3.5 text-base hover:bg-white/10"><Download className="h-5 w-5" aria-hidden />{t("Télécharger l'application Android")}</a></div>
          <p className="mt-4 max-w-2xl text-sm text-slate-400">{t`Application Android : version d'essai, ${ANDROID.megabytes} Mo. Votre téléphone vous demandera d'autoriser l'installation. Sur iPhone, utilisez Jigi dans le navigateur.`}</p>
        </div>
        <div className="relative mt-12 md:mt-16"><div className="absolute inset-x-0 bottom-0 h-1/2 bg-canvas" aria-hidden /><div className={`${wrap} relative`}><div className="md:pr-32"><Shot src={messages} alt={t("Messagerie Jigi : canaux, discussions et échanges d'une équipe")} first /></div><Image src={phone} alt={t("La même conversation sur téléphone, en mode sombre")} sizes="(min-width: 768px) 240px, 40vw" className="absolute -bottom-8 right-5 h-auto w-[34%] max-w-60 rounded-[1.6rem] border-4 border-navy-950 shadow-2xl md:right-8" /></div></div></section>

        <section id="fonctions" className={`${wrap} scroll-mt-6 space-y-20 pb-20 pt-28 md:space-y-28`}>
          {features.map((f, i) => <div key={f.title} className={`grid items-center gap-8 lg:gap-14 ${i % 2 ? "lg:grid-cols-[7fr_5fr]" : "lg:grid-cols-[5fr_7fr]"}`}><div className={i % 2 ? "lg:order-2" : ""}><f.icon className="h-8 w-8 text-link" aria-hidden /><h2 className={`${h2} mt-4`}>{f.title}</h2><p className="mt-4 text-lg text-ink-muted">{f.text}</p></div><Shot src={f.src} alt={f.alt} /></div>)}
          <p className="text-sm text-ink-muted">{t("Captures de la vraie application, avec une entreprise et des échanges fictifs.")}</p>
        </section>

        <section className="bg-navy-900 py-16 text-white md:py-24"><div className={`${wrap} grid gap-10 lg:grid-cols-2`}><div><Wifi className="h-8 w-8 text-accent-400" aria-hidden /><h2 className={`${h2} mt-4`}>{t("Jigi Lite, pour les connexions lentes")}</h2><p className="mt-4 text-lg text-slate-300">{t("La voix passe avant l'image. Vous choisissez une vidéo légère ou le son seul, et Jigi affiche les données consommées. Un message écrit hors connexion part dès que le réseau revient.")}</p></div>
          <ul className="grid content-center gap-5">{([[MessageCircle, t("Messages, mentions, groupes, fichiers et messages vocaux")], [Smartphone, t("Dans le navigateur, et à installer sur l'écran d'accueil")], [Lock, t("Chaque entreprise a son espace séparé, avec double authentification")], [Globe, t("En français et en anglais, au choix de chacun")]] as const).map(([Icon, text]) => <li key={text} className="flex items-start gap-3 text-lg"><Icon className="mt-0.5 h-6 w-6 shrink-0 text-accent-400" aria-hidden />{text}</li>)}</ul></div></section>

        <section id="tarifs" className={`${wrap} scroll-mt-6 py-20 md:py-28`}><h2 className={h2}>{t("Des tarifs clairs, en FCFA")}</h2><p className="mt-3 max-w-2xl text-lg text-ink-muted">{t("Commencez gratuitement, puis passez à l'offre complète quand votre équipe grandit.")}</p>
          <div className="mt-10 grid items-stretch gap-5 lg:grid-cols-3">{offers.map((o) => <article key={o.name} className={`card flex flex-col p-6 ${o.main ? "border-2 border-brand-500" : ""}`}><h3 className="font-display text-xl font-bold">{o.name}</h3><p className="mt-4"><span className="font-display text-4xl font-bold tabular-nums">{o.price}</span> <span className="text-sm text-ink-muted">{o.unit}</span></p><p className="mt-2 text-sm text-ink-muted">{o.note}</p><ul className="mb-7 mt-6 space-y-3 text-sm">{o.points.map((p) => <li key={p} className="flex gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" aria-hidden />{p}</li>)}</ul><Link href={o.href} className={`${o.main ? "btn-primary" : "btn-soft"} mt-auto py-3`}>{o.cta}</Link></article>)}</div>
          <p className="mt-6 text-sm text-ink-muted">{t("Une réunion de 30 minutes à 5 personnes compte 150 minutes.")} {t("Besoin de réunions plus grandes ou de plus d'enregistrement ?")} <Link className="font-medium text-link hover:underline" href="/offre?besoin=autre">{t("Écrivez-nous")}</Link>.</p></section>
      </main>
      <footer className="border-t border-line bg-surface"><div className={`${wrap} flex flex-wrap items-center gap-x-8 gap-y-2 py-8 text-sm`}><Logo /><a className="text-link hover:underline" href={`mailto:${CONTACT}`}>{CONTACT}</a><a className="text-link hover:underline" href="https://erpkudi.com">{t("Jigi fait partie de l'écosystème Kudi")}</a><div className="ml-auto -mt-8"><LangSwitch /></div></div></footer>
    </div>
  );
}
