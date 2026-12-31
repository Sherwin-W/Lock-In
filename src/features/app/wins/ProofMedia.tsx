"use client";

import { useEffect } from "react";
import type { FeedProof } from "@/features/review/types";
import { AppIcon } from "../ui";
import type { Wins } from "./useWins";

/** Your own proof in a sheet: the small picture at once, the real photo or a playable video after. */
export function ProofMedia({ proof, poster, wins, alt }: { proof: FeedProof; poster?: string; wins: Wins; alt: string }) {
  const { need } = wins;
  useEffect(() => { void need([proof.path]); }, [need, proof.path]);
  const url = wins.url(proof.path);
  if (proof.kind === "video" && url) return <video className="done-photo" src={url} poster={poster} controls muted playsInline preload="none" aria-label={alt} />;
  const picture = proof.kind === "photo" ? url ?? poster : poster;
  return picture
    // eslint-disable-next-line @next/next/no-img-element -- authorized short-lived URL
    ? <img src={picture} alt={alt} className="done-photo" />
    : <div className="done-photo empty"><AppIcon name={proof.kind === "video" ? "video" : "camera"} size={32} /></div>;
}
