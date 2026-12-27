import { OfficeScene } from "@building/components/OfficeScene";

export default function Page() {
  return (
    <OfficeScene
      floorId="demo"
      title="Prédio"
      agents={[
        { id: "aaaaaaaa", name: "Site", status: "working" },
        { id: "bbbbbbbb", name: "Loja", status: "idle" },
      ]}
    />
  );
}
