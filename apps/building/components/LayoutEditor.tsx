import type { EditorTools } from "@/features/retro-office/core/editor";
import { OBJECTS } from "@building/lib/objects";
import { Button, ErrorText, PRIMARY } from "./ui";

const STEP = 10;
const TURN = 15;
const NAMES: Record<string, string> = { wall: "Parede", couch_v: "Sofá ao alto" };
const nameOf = (type: string) => NAMES[type] ?? OBJECTS[type]?.label ?? type;
const SMALL = "px-2 py-1.5 text-xs";

/** The furniture editor of one's own floor. */
export function LayoutEditor({ tools, busy, error, canReset, onSave, onReset, onLeave }: {
  tools: EditorTools;
  busy: boolean;
  error: string;
  canReset: boolean;
  onSave: () => void;
  onReset: () => void;
  onLeave: () => void;
}) {
  const { selected, placing } = tools;
  return (
    <section
      aria-label="Decorar o andar"
      className="absolute inset-x-3 bottom-3 z-30 flex max-h-[45%] flex-col gap-3 rounded-2xl border border-white/10 bg-[#0a1d1a]/95 p-4 font-sans text-white shadow-2xl lg:inset-x-auto lg:top-3 lg:right-3 lg:bottom-auto lg:max-h-[calc(100%-1.5rem)] lg:w-72"
    >
      <h2 className="font-semibold">{selected ? nameOf(selected.type) : "Decorar o andar"}</h2>
      {selected ? (
        <>
          <p className="text-xs text-white/60">Arrasta o objeto no andar, ou usa os botões.</p>
          <div className="grid grid-cols-4 gap-2">
            <Button className={SMALL} aria-label="Mover para a esquerda" onClick={() => tools.move(-STEP, 0)}>←</Button>
            <Button className={SMALL} aria-label="Mover para trás" onClick={() => tools.move(0, -STEP)}>↑</Button>
            <Button className={SMALL} aria-label="Mover para a frente" onClick={() => tools.move(0, STEP)}>↓</Button>
            <Button className={SMALL} aria-label="Mover para a direita" onClick={() => tools.move(STEP, 0)}>→</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className={SMALL} onClick={() => tools.rotate(TURN)}>Rodar</Button>
            <Button className={`${SMALL} border-red-400/30 text-red-100`} onClick={tools.remove}>Tirar</Button>
            <Button className={SMALL} onClick={tools.cancel}>Escolher outro</Button>
          </div>
        </>
      ) : placing ? (
        <>
          <p className="text-sm text-[#b4e979]">
            {placing === "wall"
              ? "Clica onde a parede começa e depois onde acaba."
              : `Clica no andar para pôr: ${nameOf(placing)}.`}
          </p>
          <Button className={`${SMALL} self-start`} onClick={tools.cancel}>Cancelar</Button>
        </>
      ) : (
        <>
          <p className="text-xs text-white/60">Clica num objeto do andar para o mudar, ou junta um novo.</p>
          <div className="grid min-h-0 grid-cols-2 gap-2 overflow-y-auto">
            {tools.types.map((type) => (
              <Button key={type} className={`${SMALL} shrink-0`} onClick={() => tools.place(type)}>{nameOf(type)}</Button>
            ))}
          </div>
        </>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2 border-t border-white/10 pt-3">
        <Button disabled={busy} className={`${SMALL} ${PRIMARY}`} onClick={onSave}>Guardar</Button>
        <Button disabled={busy} className={SMALL} onClick={onLeave}>Sair sem guardar</Button>
        {canReset ? <Button disabled={busy} className={SMALL} onClick={onReset}>Voltar ao original</Button> : null}
      </div>
    </section>
  );
}
