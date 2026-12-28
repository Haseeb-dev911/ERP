import clsx from "clsx";
import { Check } from "lucide-react";
import { STEPS } from "./fields";

/** Where the form is. Steps already reached can be opened; an existing employee can open any. */
export function StepList({ step, reached, anyStep, onShow }: { step: number; reached: number; anyStep: boolean; onShow: (step: number) => void }) {
  return (
    <ol className="mb-4 grid max-w-3xl gap-2 sm:grid-cols-4" aria-label="Steps">
      {STEPS.map((name, i) => {
        const open = anyStep || i <= reached;
        return (
          <li key={name}>
            <button type="button" className={clsx("step", i === step && "step-current", open && i < reached && "step-done")} disabled={!open}
              aria-current={i === step ? "step" : undefined} onClick={() => onShow(i)}>
              <span className="step-number">{i < reached && i !== step ? <Check size={13} /> : i + 1}</span>{name}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
