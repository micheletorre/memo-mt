import { Lock, ShieldCheck } from "lucide-react";
import TalkingFaceIcon from "./TalkingFaceIcon";

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized:
    "Accesso negato: questo archivio è privato e accessibile solo all'account Google autorizzato.",
  missing_config:
    "Configurazione OAuth incompleta: imposta GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nelle variabili d'ambiente.",
  oauth_denied: "Accesso con Google annullato.",
  invalid_state: "Sessione di login scaduta. Riprova.",
  token_exchange: "Errore durante la verifica con Google. Riprova.",
  userinfo_failed: "Impossibile verificare l'email Google.",
};

export default function LoginView({
  errorCode,
  oauthConfigured,
}: {
  errorCode?: string;
  oauthConfigured: boolean;
}) {
  const errorText = errorCode ? ERROR_MESSAGES[errorCode] : null;

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#07080d] px-4 text-slate-100">
      <div className="pointer-events-none fixed inset-0 bg-neural-grid opacity-70" />
      <div className="pointer-events-none fixed top-1/3 left-1/2 h-[420px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-tr from-indigo-600/25 via-cyan-500/15 to-violet-600/20 blur-[120px]" />

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-white/15 bg-slate-900/75 p-8 shadow-[0_0_90px_-20px_rgba(99,102,241,0.45)] backdrop-blur-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/30 bg-gradient-to-br from-indigo-500/20 to-cyan-500/10">
            <TalkingFaceIcon state="idle" className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-white">
              MEMO<span className="text-cyan-400">·</span>MT
            </h1>
            <p className="text-xs font-medium tracking-wider text-slate-400 uppercase">
              Personal Neural Archive
            </p>
          </div>
        </div>

        <p className="mb-6 text-sm leading-relaxed text-slate-300">
          Archivio personale privato. Accedi con il tuo account Google autorizzato per
          consultare e salvare le tue note da PC o smartphone.
        </p>

        {errorText && (
          <div className="mb-5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs leading-relaxed text-rose-200">
            {errorText}
          </div>
        )}

        {oauthConfigured ? (
          <a
            href="/api/auth/google"
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-white px-5 py-3.5 text-sm font-semibold text-slate-950 shadow-lg transition hover:bg-slate-100"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continua con Google
          </a>
        ) : (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-200">
            <p className="font-semibold">Configurazione Google OAuth richiesta</p>
            <p className="mt-1 text-amber-200/80">
              Imposta <code className="rounded bg-black/40 px-1">GOOGLE_CLIENT_ID</code> e{" "}
              <code className="rounded bg-black/40 px-1">GOOGLE_CLIENT_SECRET</code> per
              abilitare l&apos;accesso con Google.
            </p>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3" /> Accesso singolo protetto
          </span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3 w-3 text-emerald-400" /> Whitelist attiva
          </span>
        </div>
      </div>
    </div>
  );
}
