import Image from "next/image";
import type { ReactNode } from "react";

export const deliverableSubmissionDuration = 9800;

export function DeliverableSubmittedScene({ status, paused, allo = false, pictures }: {
  status: "idle" | "running" | "complete";
  paused: boolean;
  allo?: boolean;
  pictures?: ReactNode;
}) {
  return <section
    className={`deliverable-submit-analysis deliverable-${status} ${paused ? "planning-paused" : ""}`}
    data-allo-stage={allo ? "9" : undefined}
    aria-label={allo ? "Merelin submits the outfit images for human verification" : "Completed work submitted for independent verification"}
  >
    <div className="deliverable-actor deliverable-worker">
      <div className="deliverable-thought deliverable-worker-thought" role="status">
        <p>{allo ? "Sending the completed designs" : "Sending the completed result"}</p>
      </div>
      <Image src={allo ? "/allo-designer-robot-standing-v2.png" : "/hired-agent-worker-robot-v4.png"}
        alt={allo ? "Merelin, the hired designer" : "Steve, the hired agent"}
        width={allo ? 1254 : 1236} height={allo ? 1254 : 1272} />
      <span className="deliverable-actor-shadow" aria-hidden="true" />
    </div>
    <div className="deliverable-actor deliverable-manager">
      <div className="deliverable-thought deliverable-manager-thought" role="status"><p>Receiving the finished task</p></div>
      <Image src="/cute-workflow-robot-green-bright.png" alt="Manager receiving the completed work" width={1199} height={1312} />
      <span className="deliverable-actor-shadow" aria-hidden="true" />
    </div>
    <div className={`deliverable-document-stack ${pictures ? "deliverable-picture-stack" : ""}`} aria-hidden="true">
      {pictures ?? <>
        <span className="deliverable-sheet deliverable-sheet-back" />
        <span className="deliverable-sheet deliverable-sheet-middle" />
        <span className="deliverable-sheet deliverable-sheet-front" />
      </>}
    </div>
    <div className="deliverable-verification-box" aria-label="Queued for verification">
      <Image className="deliverable-verification-box-image" src="/verification-open-box-v2.png" alt="" width={1655} height={950} />
      <strong>FOR VERIFICATION</strong>
    </div>
  </section>;
}
