'use client';

import { useCallback, useReducer, useRef } from 'react';
import { Header } from '@/components/Header';
import { Hero } from '@/components/Hero';
import { UploadZone } from '@/components/UploadZone';
import { FileCard } from '@/components/FileCard';
import { ProcessingStatus } from '@/components/ProcessingStatus';
import { ResultView } from '@/components/ResultView';
import { ErrorCard } from '@/components/ErrorCard';
import { Footer } from '@/components/Footer';
import { InstallHint } from '@/components/InstallHint';
import { TranscriptionError, transcribeFile } from '@/lib/api-client';
import type { AppAction, AppError, AppState } from '@/types';

const initialState: AppState = { kind: 'idle' };

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'FILE_SELECTED':
      return { kind: 'fileSelected', file: action.file };
    case 'START_PROCESSING':
      return { kind: 'processing', file: action.file, stage: 'uploading' };
    case 'STAGE_CHANGE':
      return state.kind === 'processing'
        ? { ...state, stage: action.stage }
        : state;
    case 'SUCCESS':
      return { kind: 'success', file: action.file, result: action.result };
    case 'ERROR':
      return { kind: 'error', file: action.file, error: action.error };
    case 'RESET':
      return initialState;
    default:
      return state;
  }
}

function toAppError(e: unknown): AppError {
  if (e instanceof TranscriptionError) {
    return { code: e.code, message: e.message };
  }
  if (e instanceof DOMException && e.name === 'AbortError') {
    return { code: 'UNKNOWN', message: 'Cancelled.' };
  }
  if (e instanceof Error) {
    return { code: 'UNKNOWN', message: e.message };
  }
  return { code: 'UNKNOWN', message: 'Something went wrong.' };
}

export default function HomePage() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const abortRef = useRef<AbortController | null>(null);

  const lastLangRef = useRef<string>('ru');

  const runTranscription = useCallback(async (file: File, language: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    lastLangRef.current = language;

    dispatch({ type: 'START_PROCESSING', file });

    try {
      const result = await transcribeFile(
        file,
        language,
        (stage) => dispatch({ type: 'STAGE_CHANGE', stage }),
        controller.signal
      );
      if (controller.signal.aborted) return;
      dispatch({ type: 'SUCCESS', file, result });
    } catch (err) {
      if (controller.signal.aborted) return; // user cancelled — handled by cancel handler
      dispatch({ type: 'ERROR', file, error: toAppError(err) });
    }
  }, []);

  const cancelProcessing = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: 'RESET' });
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: 'RESET' });
  }, []);

  const scrollToUpload = useCallback(() => {
    document
      .getElementById('upload')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const goHome = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: 'RESET' });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  return (
    <>
      <Header onHome={goHome} />
      <main className="flex-1 flex flex-col">
        {state.kind === 'idle' && (
          <>
            <Hero onCTA={scrollToUpload} />
            <UploadZone
              onFile={(file) => dispatch({ type: 'FILE_SELECTED', file })}
            />
          </>
        )}

        {state.kind === 'fileSelected' && (
          <FileCard
            file={state.file}
            onConfirm={(language) => runTranscription(state.file, language)}
            onCancel={reset}
          />
        )}

        {state.kind === 'processing' && (
          <ProcessingStatus
            file={state.file}
            stage={state.stage}
            onCancel={cancelProcessing}
          />
        )}

        {state.kind === 'success' && (
          <ResultView
            result={state.result}
            onNew={reset}
            onResultUpdate={(updated) =>
              dispatch({ type: 'SUCCESS', file: state.file, result: updated })
            }
          />
        )}

        {state.kind === 'error' && (
          <ErrorCard
            error={state.error}
            file={state.file}
            onRetry={() =>
              state.file && runTranscription(state.file, lastLangRef.current)
            }
            onReset={reset}
          />
        )}
      </main>
      <Footer />
      <InstallHint />
    </>
  );
}
