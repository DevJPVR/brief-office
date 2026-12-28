import { LOCAL_PAGE } from "@building/lib/local";
import { PRIMARY } from "./ui";

const PLACES = [
  { path: "/conversas", title: "As minhas conversas", text: "Lê ao vivo as sessões do Claude Code abertas neste PC." },
  { path: "/prs", title: "Os meus PRs", text: "Vê e responde aos teus pull requests, com a tua conta do GitHub." },
];

/** Links to pages of the program on this computer. The building itself never gets what they show. */
export function PrivatePanel() {
  return (
    <>
      <p className="text-sm text-white/75">
        Isto só tu vês. Abre-se numa página do teu próprio PC, e nem o prédio nem os teus colegas recebem o que lá está.
      </p>
      <ul className="flex flex-col gap-2">
        {PLACES.map(({ path, title, text }) => (
          <li key={path} className="flex flex-col gap-2 rounded-lg bg-black/40 p-3 text-sm">
            <p>{text}</p>
            <a
              href={`${LOCAL_PAGE}${path}`}
              target="_blank"
              rel="noreferrer"
              className={`self-start rounded-lg border px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[#93da43] ${PRIMARY}`}
            >
              {title}
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-white/60">
        Se a página não abrir ou aparecer só “{"{}"}”, falta instalar ou atualizar o programa neste PC: carrega em “Ligar os meus
        agentes”. As conversas de outro PC só se vêem nesse PC.
      </p>
    </>
  );
}
