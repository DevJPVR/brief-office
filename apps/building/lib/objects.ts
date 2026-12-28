import type { CallAction, VisitorObject } from "@/features/retro-office/core/visits";

/** What every object on a floor is called and what happens when someone clicks it. */

const go = (seconds: number, ...lines: string[]): CallAction => ({ kind: "call", pose: "stand", people: 1, seconds, lines });
const sit = (seconds: number, ...lines: string[]): CallAction => ({ ...go(seconds, ...lines), pose: "sit" });
const gather = (seconds: number, ...lines: string[]): CallAction => ({ ...go(seconds, ...lines), people: 4 });

const call = (label: string, action: CallAction, hint = "clica para chamar um agente"): VisitorObject => ({ label, hint, action });
const desk = (label: string): VisitorObject => ({
  label,
  hint: "clica para ver quem trabalha aqui",
  action: { kind: "desk", elsewhere: sit(15, "Só cinco minutos.") },
});
const gym = (label: string, line: string): VisitorObject =>
  call(label, { kind: "call", pose: "workout", people: 1, seconds: 25, lines: [line] }, "clica para pôr um agente a treinar");

const TOGETHER = "clica para juntar agentes";

export const OBJECTS: Record<string, VisitorObject> = {
  desk_cubicle: desk("Secretária"),
  executive_desk: desk("Secretária"),
  chair: desk("Cadeira"),
  computer: desk("Computador"),
  keyboard: desk("Teclado"),
  mouse: desk("Rato"),
  mug: desk("Caneca"),

  pingpong: { label: "Pingue-pongue", hint: "clica para começar um jogo", action: { kind: "pingpong" } },
  jukebox: call(
    "Jukebox",
    { kind: "call", pose: "dance", people: 6, seconds: 25, lines: ["Adoro esta!", "Danço em ciclo infinito.", "Aumenta o som!"] },
    "clica para dançar",
  ),

  treadmill: gym("Passadeira", "A correr em produção."),
  weight_bench: gym("Banco de musculação", "Só mais uma!"),
  dumbbell_rack: gym("Halteres", "Isto pesa mais do que o node_modules."),
  kettlebell_rack: gym("Kettlebells", "Mais uma série."),
  exercise_bike: gym("Bicicleta", "Pedalo e não saio do sítio."),
  rowing_machine: gym("Máquina de remo", "Contra a corrente!"),
  punching_bag: gym("Saco de boxe", "Este é pelos bugs."),
  yoga_mat: gym("Tapete de ioga", "Inspira… expira…"),

  round_table: { label: "Mesa de reunião", hint: "clica para a reunião da semana", action: { kind: "open", panel: "week" } },
  table_rect: call("Mesa", { ...gather(15, "Que se passa por aqui?", "Vim ver."), people: 2 }, TOGETHER),
  beanbag: call("Pufe", sit(20, "Que bem que se está aqui.")),
  couch: call("Sofá", sit(20, "Cinco minutos de descanso.")),
  couch_v: call("Sofá", sit(20, "Cinco minutos de descanso.")),

  coffee_machine: call("Máquina de café", go(10, "Pausa para café.")),
  water_cooler: call("Bebedouro", go(8, "Hora de beber água.")),
  fridge: call("Frigorífico", go(8, "Quem comeu o meu iogurte?")),
  stove: call("Fogão", go(12, "Cheira bem!")),
  microwave: call("Micro-ondas", go(10, "Só mais trinta segundos.")),
  sink: call("Lava-loiça", go(8, "Mãos lavadas.")),
  dishwasher: call("Máquina da loiça", go(8, "Está limpa ou suja?")),
  wall_cabinet: call("Armário da cozinha", go(8, "Onde estão as bolachas?")),
  cabinet: call("Armário", go(8, "Está tudo arrumado.")),
  vending: call("Máquina de vendas", go(10, "Um chocolate, por favor.")),

  bookshelf: { label: "Estante", hint: "clica para ver os truques da equipa", action: { kind: "open", panel: "tips" } },
  whiteboard: { label: "Quadro branco", hint: "clica para ver os pedidos de ajuda", action: { kind: "open", panel: "help" } },
  kanban_board: { label: "Quadro de tarefas", hint: "clica para ver as tarefas do ClickUp", action: { kind: "open", panel: "tasks" } },
  easel: call("Cavalete", go(15, "Hoje sinto-me artista.")),
  printer: call("Impressora", go(8, "Ainda se imprime?")),
  plant: call("Planta", go(8, "Precisa de água.")),
  trash: call("Caixote do lixo", go(6, "Lixo no lixo.")),

  atm: call("Multibanco", go(10, "Só vim ver o saldo.")),
  sms_booth: { label: "Cabine de mensagens", hint: "clica para as tuas conversas", action: { kind: "open", panel: "private" } },
  phone_booth: call("Cabine telefónica", go(12, "Está lá?")),
  server_rack: call("Servidores", go(12, "Tudo a funcionar?")),
  server_terminal: { label: "Terminal dos servidores", hint: "clica para os teus PRs", action: { kind: "open", panel: "private" } },
  qa_terminal: call("Terminal de testes", go(12, "Vamos testar isto.")),
  device_rack: call("Dispositivos de teste", go(12, "Qual experimento primeiro?")),
  test_bench: call("Bancada de testes", go(12, "Na minha máquina funciona.")),

  clock: { label: "Relógio", hint: "clica para ver as horas", action: { kind: "clock" } },
  lamp: { label: "Candeeiro", hint: "clica para acender ou apagar", action: { kind: "lamp" } },
  door: { label: "Porta", hint: "clica para abrir ou fechar", action: { kind: "door" } },
};
