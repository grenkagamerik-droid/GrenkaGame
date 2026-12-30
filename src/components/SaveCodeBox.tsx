import React, { useState } from 'react';
import { KeyRound, Copy, Check, ClipboardPaste, EyeOff } from 'lucide-react';
import type { GameProgress } from '../game/types';
import { decodeSaveCode, describeSaveCode, encodeSaveCode, SAVE_CODE_PREFIX } from '../game/savecode';

// 5.2 «Код сохранения»: перенос прогресса строкой (скопировал на телефоне — вставил на ПК).
// Блок живёт в модалке настроек рядом с «Экспорт/Импорт JSON»; подтверждение импорта —
// общее (onPendingImport из GameModals), чтобы код и файл шли одним путём.

interface SaveCodeBoxProps {
  prog: GameProgress;
  onPendingImport: (prog: GameProgress, whenLabel: string) => void;
  onToast: (message: string) => void;
}

export const SaveCodeBox: React.FC<SaveCodeBoxProps> = ({ prog, onPendingImport, onToast }) => {
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const makeCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await encodeSaveCode(prog);
      setCode(next);
      setCopied(false);
    } catch {
      onToast('Не удалось собрать код сохранения');
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!code) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        throw new Error('no clipboard');
      }
    } catch {
      // запасной путь: выделить текстовое поле и скопировать командой
      const ta = document.getElementById('save-code-out') as HTMLTextAreaElement | null;
      if (ta) {
        ta.focus();
        ta.select();
        try {
          document.execCommand('copy');
        } catch {
          /* ничего не остаётся — пользователь скопирует вручную */
        }
      }
    }
    setCopied(true);
    onToast('Код сохранения скопирован');
    window.setTimeout(() => setCopied(false), 1800);
  };

  const checkCode = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await decodeSaveCode(input);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onPendingImport(res.prog, describeSaveCode(res.prog, res.date));
      setInput('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white/[0.035] border border-[var(--brass)]/22 p-4 space-y-2.5">
      <div className="text-xs font-bold text-[var(--brass-soft)] flex items-center gap-1.5">
        <KeyRound className="w-4 h-4" /> Код сохранения
      </div>
      <p className="text-xs text-[var(--paper-2)]">
        Короткий текст вместо файла: скопируй код здесь и вставь его в настройках на другом устройстве.
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={makeCode}
          disabled={busy}
          className="min-w-[44px] min-h-[44px] px-3 rounded-xl btn-teal text-xs font-bold disabled:opacity-60"
        >
          {code ? 'Обновить код' : 'Получить код'}
        </button>
        {code && (
          <>
            <button
              type="button"
              onClick={copyCode}
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-[var(--cinnabar-2)]/16 hover:bg-[var(--cinnabar-2)]/26 border border-[var(--brass)]/45 text-[var(--paper)] text-xs font-bold flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Скопировано' : 'Копировать'}
            </button>
            <button
              type="button"
              onClick={() => setCode(null)}
              className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)] text-xs font-semibold flex items-center gap-1.5"
            >
              <EyeOff className="w-3.5 h-3.5" /> Скрыть
            </button>
          </>
        )}
      </div>

      {code && (
        <textarea
          id="save-code-out"
          readOnly
          value={code}
          aria-label="Код сохранения"
          onFocus={(e) => e.currentTarget.select()}
          className="w-full h-24 rounded-xl bg-[var(--ink-900)] border border-[var(--brass)]/30 px-3 py-2 text-[10px] leading-snug font-mono text-[var(--paper)] break-all resize-none select-all"
        />
      )}

      <div className="pt-1 border-t border-white/10 space-y-2">
        <label className="block text-[11px] font-semibold text-[var(--paper-2)]" htmlFor="save-code-in">
          Импорт по коду
        </label>
        <textarea
          id="save-code-in"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError(null);
          }}
          placeholder={`Вставь код ${SAVE_CODE_PREFIX}…`}
          className="w-full h-16 rounded-xl bg-[var(--ink-900)] border border-[var(--brass)]/30 px-3 py-2 text-[10px] leading-snug font-mono text-[var(--paper)] break-all resize-none"
        />
        {error && (
          <div role="alert" className="text-xs text-[var(--cinnabar-mist-2)] font-semibold">
            {error}
          </div>
        )}
        <button
          type="button"
          onClick={checkCode}
          disabled={busy || input.trim().length === 0}
          className="min-w-[44px] min-h-[44px] px-3 rounded-xl btn-emerald text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
        >
          <ClipboardPaste className="w-3.5 h-3.5" /> Проверить код
        </button>
      </div>
    </div>
  );
};
