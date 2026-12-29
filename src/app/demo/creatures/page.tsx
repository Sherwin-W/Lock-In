import { notFound } from "next/navigation";
import { isLocalMode } from "@/lib/local/mode";
import { PILLARS } from "@/features/app/stats/pillars";
import { PillarCreature } from "@/features/app/stats/PillarCreature";

/** Dev-only gallery of every pillar creature form. */
export default function CreatureGallery() {
  if (!isLocalMode()) notFound();
  return <div className="creature-gallery">
    {PILLARS.map((p) => <section key={p.id}>
      <h2 style={{ color: p.deep }}>{p.name}</h2>
      <div className="creature-row">{p.stages.map((name, i) => <figure key={name}>
        <PillarCreature pillar={p.id} stage={i} size={110} /><figcaption>{name}</figcaption></figure>)}</div>
    </section>)}
  </div>;
}
