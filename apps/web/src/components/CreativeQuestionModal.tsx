import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, ChevronLeft, X, MessageCircle } from "lucide-react";
import type { CreativeQuestion, CreativeAnswer } from "@bod/shared";
import { useTranslation } from "../contexts/I18nContext";

interface CreativeQuestionModalProps {
  questions: CreativeQuestion[];
  onComplete: (answers: CreativeAnswer[]) => void;
  onSkip: () => void;
}

export function CreativeQuestionModal({
  questions,
  onComplete,
  onSkip,
}: CreativeQuestionModalProps) {
  const { t } = useTranslation();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<CreativeAnswer[]>([]);
  const [selectedValue, setSelectedValue] = useState<string | null>(null);
  const [customValue, setCustomValue] = useState("");
  const [isCustom, setIsCustom] = useState(false);
  const [animDir, setAnimDir] = useState<"in" | "out">("in");

  const current = questions[currentIndex];
  const isLast = currentIndex === questions.length - 1;
  const isFirst = currentIndex === 0;

  // Entrance animation
  useEffect(() => {
    setAnimDir("in");
  }, [currentIndex]);

  // Prevent background scrolling when modal is open
  useEffect(() => {
    document.body.classList.add("modal-open");
    return () => {
      document.body.classList.remove("modal-open");
    };
  }, []);

  function handleSelect(value: string) {
    setSelectedValue(value);
    setIsCustom(false);
    setCustomValue("");
  }

  function handleCustomFocus() {
    setIsCustom(true);
    setSelectedValue(null);
  }

  function handleNext() {
    const answerValue = isCustom ? customValue.trim() : selectedValue;
    if (!answerValue) return;

    const newAnswer: CreativeAnswer = {
      questionId: current.id,
      value: answerValue,
      isCustom,
    };
    const updatedAnswers = [...answers, newAnswer];
    setAnswers(updatedAnswers);

    if (isLast) {
      onComplete(updatedAnswers);
    } else {
      setAnimDir("out");
      requestAnimationFrame(() => {
        setTimeout(() => {
          setCurrentIndex((i) => i + 1);
          setSelectedValue(null);
          setCustomValue("");
          setIsCustom(false);
          setAnimDir("in");
        }, 150);
      });
    }
  }

  function handleBack() {
    if (isFirst) return;
    setAnimDir("out");
    requestAnimationFrame(() => {
      setTimeout(() => {
        setCurrentIndex((i) => i - 1);
        const prev = answers[currentIndex - 1];
        if (prev) {
          if (prev.isCustom) {
            setIsCustom(true);
            setCustomValue(prev.value);
            setSelectedValue(null);
          } else {
            setSelectedValue(prev.value);
            setIsCustom(false);
            setCustomValue("");
          }
        }
        setAnswers((a) => a.slice(0, -1));
        setAnimDir("in");
      }, 150);
    });
  }

  const canProceed = isCustom ? customValue.trim().length > 0 : selectedValue !== null;

  return createPortal(
    <div className="cq-wrap" data-testid="creative-question-modal">
      <div className="cq-card">
        {/* Header */}
        <div className="cq-head">
          <div className="cq-head-left">
            <MessageCircle size={15} />
            <span className="cq-head-label">{t("cq.title")}</span>
          </div>
          <div className="cq-head-right">
            <span className="cq-dots">
              {questions.map((_, i) => (
                <span
                  key={i}
                  className={`cq-dot ${i === currentIndex ? "cq-dot--active" : i < currentIndex ? "cq-dot--done" : ""}`}
                />
              ))}
            </span>
            <button
              type="button"
              className="cq-x"
              onClick={onSkip}
              aria-label={t("cq.skip")}
              data-testid="cq-skip"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className={`cq-body ${animDir === "out" ? "cq-body--out" : "cq-body--in"}`}>
          {current.reason && (
            <p className="cq-hint">{current.reason}</p>
          )}
          <h3 className="cq-qq">{current.question}</h3>

          <div className="cq-opts">
            {current.options.map((opt, i) => {
              const on = selectedValue === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`cq-opt ${on ? "cq-opt--on" : ""}`}
                  onClick={() => handleSelect(opt.value)}
                  data-testid="cq-option"
                  style={{ animationDelay: `${i * 40}ms` }}
                >
                  <span className="cq-radio" />
                  <span className="cq-opt-text">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {current.allowCustom && (
            <div className="cq-free">
              <textarea
                className={`cq-free-input ${isCustom ? "cq-free-input--on" : ""}`}
                rows={2}
                value={customValue}
                onChange={(e) => setCustomValue(e.target.value)}
                onFocus={handleCustomFocus}
                placeholder={t("cq.custom.placeholder")}
                data-testid="cq-custom-input"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="cq-foot">
          {!isFirst ? (
            <button type="button" className="cq-prev" onClick={handleBack}>
              <ChevronLeft size={15} />
            </button>
          ) : (
            <span className="cq-skip-text" onClick={onSkip}>{t("cq.skip")}</span>
          )}
          <button
            type="button"
            className="cq-go"
            disabled={!canProceed}
            onClick={handleNext}
            data-testid="cq-next"
          >
            {isLast ? t("cq.complete") : t("cq.next")}
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
