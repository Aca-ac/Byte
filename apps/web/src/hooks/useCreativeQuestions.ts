import { useState, useCallback } from "react";
import type { CreativeQuestion, CreativeAnswer } from "@bod/shared";

/**
 * Manages the creative question flow:
 * - Holds pending questions
 * - Collects answers
 * - Triggers re-generation with answers
 */
export function useCreativeQuestions() {
  const [questions, setQuestions] = useState<CreativeQuestion[]>([]);
  const [answers, setAnswers] = useState<CreativeAnswer[]>([]);
  const [isShowingQuestions, setIsShowingQuestions] = useState(false);
  const [hasAnswered, setHasAnswered] = useState(false);

  const showQuestions = useCallback((newQuestions: CreativeQuestion[]) => {
    if (newQuestions.length === 0) return;
    setQuestions(newQuestions);
    setIsShowingQuestions(true);
    setHasAnswered(false);
  }, []);

  const completeQuestions = useCallback((newAnswers: CreativeAnswer[]) => {
    setAnswers(newAnswers);
    setIsShowingQuestions(false);
    setHasAnswered(true);
  }, []);

  const skipQuestions = useCallback(() => {
    setIsShowingQuestions(false);
    setHasAnswered(true);
  }, []);

  const reset = useCallback(() => {
    setQuestions([]);
    setAnswers([]);
    setIsShowingQuestions(false);
    setHasAnswered(false);
  }, []);

  return {
    questions,
    answers,
    isShowingQuestions,
    hasAnswered,
    showQuestions,
    completeQuestions,
    skipQuestions,
    reset,
  };
}
