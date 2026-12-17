const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Abre una ventana nueva de presentación. Debe llamarse directamente desde el clic
 * para que el navegador no bloquee la ventana emergente.
 */
export const openPresentationWindow = (title: string): Window | null => {
  const win = window.open('', '_blank', 'width=1280,height=800');
  if (!win) return null;

  win.document.open();
  win.document.write(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    html, body { margin: 0; height: 100%; background: #0f172a; overflow: hidden; }
    body { display: flex; align-items: center; justify-content: center; }
    .loading { color: #e2e8f0; font-family: system-ui, sans-serif; font-size: 14px; font-weight: 600; }
  </style>
</head>
<body><p class="loading">Generando presentación…</p></body>
</html>`);
  win.document.close();
  return win;
};

/**
 * Muestra el PDF generado dentro de la ventana de presentación, ocupando toda la pantalla.
 */
export const showPdfInPresentationWindow = (win: Window, blobUrl: string, title: string): void => {
  win.document.open();
  win.document.write(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    html, body { margin: 0; height: 100%; background: #0f172a; overflow: hidden; }
    iframe { border: 0; display: block; width: 100%; height: 100%; background: #fff; }
    .bar { position: fixed; top: 10px; right: 10px; z-index: 10; display: flex; gap: 8px; }
    .bar button {
      border: 0; border-radius: 8px; padding: 8px 12px; cursor: pointer;
      background: rgba(15, 23, 42, 0.78); color: #fff; font: 700 12px system-ui, sans-serif;
      backdrop-filter: blur(4px);
    }
    .bar button:hover { background: #1e293b; }
  </style>
</head>
<body>
  <div class="bar">
    <button type="button" onclick="document.documentElement.requestFullscreen && document.documentElement.requestFullscreen()">Pantalla completa</button>
    <button type="button" onclick="window.close()">Cerrar</button>
  </div>
  <iframe src="${blobUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH" title="${escapeHtml(title)}"></iframe>
</body>
</html>`);
  win.document.close();
  win.focus();
};
