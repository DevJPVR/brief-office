import { EntrancePage, ErrorText, PrivacyNote } from "./ui";

const PROBLEMS: Record<string, string> = {
  dominio: "Essa conta não pertence à organização deste prédio. Escolhe a tua conta de trabalho.",
  retirado: "O teu acesso ao prédio foi retirado. Fala com quem o administra.",
  cheio: "O prédio está cheio. Fala com quem o administra.",
  cancelado: "A entrada foi cancelada.",
  falhou: "Não foi possível entrar. Tenta de novo.",
};

export function SignIn({ problem }: { problem: string | null }) {
  return (
    <EntrancePage title="Entrar no prédio">
      <p className="text-sm text-white/75">
        Entra com a tua conta Google de trabalho. Ficas com um andar teu, onde podes mostrar os teus agentes.
      </p>
      <ErrorText>{problem ? (PROBLEMS[problem] ?? PROBLEMS.falhou) : null}</ErrorText>
      {/* An API route that redirects to Google, so it needs a full page load. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a
        href="/api/login"
        className="rounded-lg bg-white px-3 py-2.5 text-center text-sm font-semibold text-neutral-900 transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93da43]"
      >
        Entrar com Google
      </a>
      <PrivacyNote />
    </EntrancePage>
  );
}
