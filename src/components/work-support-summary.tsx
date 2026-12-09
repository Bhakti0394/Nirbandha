import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  WORK_SUPPORT_KEYS,
  WORK_SUPPORT_LABELS,
  WORK_SUPPORT_STATUSES,
  workSupportExcerptRank,
  type WorkDetails,
  type WorkSupportKey,
} from "@/lib/work-support";

export function WorkSupportSummary({
  title,
  details,
  preferences,
  sourceExcerpt,
}: {
  title: string;
  details?: WorkDetails | undefined;
  preferences: WorkSupportKey[];
  sourceExcerpt?: string | undefined;
}) {
  const id = useId();
  const [showQuestion, setShowQuestion] = useState(false);
  const [message, setMessage] = useState("");
  const keys = WORK_SUPPORT_KEYS.filter(
    (key) => preferences.includes(key) || details?.support[key],
  );
  const toAsk = preferences.filter((key) => details?.support[key] !== "available");
  const needs = toAsk.map((key) => WORK_SUPPORT_LABELS[key].toLowerCase()).join(", ");
  const question = [
    `Hello, I’m interested in the ${title} role.`,
    !details?.duties &&
      "Could you describe the regular job duties, including any frequent manual tasks?",
    needs && `Could you tell me whether ${needs} would be possible for this role?`,
    !needs &&
      !preferences.length &&
      "What work supports are available or can be discussed for this role?",
    "Thank you.",
  ]
    .filter(Boolean)
    .join(" ");

  async function copyQuestion() {
    try {
      await navigator.clipboard.writeText(question);
      setMessage("Question copied.");
    } catch {
      setMessage("Copy is unavailable here. You can select and copy the question below.");
    }
  }

  return (
    <section
      aria-labelledby={id}
      className="mt-3 space-y-2 rounded-lg border border-border p-3 text-sm"
    >
      <h3 id={id} className="font-semibold">
        Duties and work support
      </h3>
      <p className="whitespace-pre-line">
        <strong>Regular duties</strong> · {details?.duties || "Not specified"}
      </p>
      {keys.length ? (
        <dl className="space-y-1">
          {keys.map((key) => {
            const status = details?.support[key];
            return (
              <div key={key} className="flex flex-wrap gap-x-2">
                <dt className="font-medium">{WORK_SUPPORT_LABELS[key]}</dt>
                <dd>
                  {status
                    ? WORK_SUPPORT_STATUSES[status]
                    : workSupportExcerptRank(sourceExcerpt, [key])
                      ? "Mentioned in source excerpt"
                      : "Not specified"}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : !sourceExcerpt ? (
        <p>
          <strong>Work support</strong> · Not specified
        </p>
      ) : null}
      {sourceExcerpt && (
        <p>
          <strong>Source excerpt</strong> · “{sourceExcerpt}”
        </p>
      )}
      {(!details?.duties || toAsk.length > 0 || !keys.length) && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-expanded={showQuestion}
          aria-controls={showQuestion ? `${id}-question` : undefined}
          onClick={() => {
            setShowQuestion(!showQuestion);
            setMessage("");
          }}
        >
          {showQuestion ? "Hide employer question" : "Draft a question for the employer"}
        </Button>
      )}
      {showQuestion && (
        <div id={`${id}-question`} className="space-y-2">
          <label htmlFor={`${id}-text`} className="block font-medium">
            Question to copy
          </label>
          <Textarea
            id={`${id}-text`}
            readOnly
            value={question}
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button type="button" size="sm" variant="outline" onClick={() => void copyQuestion()}>
            Copy question
          </Button>
          <p role="status">{message}</p>
        </div>
      )}
    </section>
  );
}
