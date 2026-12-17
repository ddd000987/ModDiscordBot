export function Mascot({ compact = false }: { compact?: boolean }) {
  return (
    <svg aria-hidden="true" className={compact ? 'logo' : 'mascot'}
      viewBox={compact ? '2 0 28 22' : '0 0 32 32'} shapeRendering="crispEdges">
      <path fill="#171940" d="M14 0h4v4h-1v2h8v2h2v3h3v8h-3v2h-3v1H8v-1H5v-2H2v-8h3V8h2V6h8V4h-1Z" />
      <path fill="#a49aff" d="M15 3h2v4h-2zM3 12h3v6H3zm23 0h3v6h-3z" />
      <path fill="#74ffdc" d="M14 0h4v4h-4zM3 13h2v3H3zm24 0h2v3h-2z" />
      <path fill="#bcb7ff" d="M8 7h16v2h2v10h-2v2H8v-2H6V9h2z" />
      <path fill="#fff" d="M8 7h15v1h2v9h-2v2H8v-1H6V9h2z" />
      <path fill="#21204d" d="M10 10h12v1h2v6h-2v1H10v-1H8v-6h2z" />
      <path fill="#0e1539" d="M10 11h12v1h1v4H9v-4h1z" />
      <path className="eyes" fill="#69ffdd" d="M11 12h2v4h-2zm8 0h2v4h-2z" />
      <path fill="#ff99c9" d="M10 16h2v1h-2zm10 0h2v1h-2z" />
      {!compact && (
        <>
          <path fill="#171940" d="M10 22h12v6h-2v2h-8v-2h-2zM5 22h4v5H4v-4h1zm18 0h4v1h1v4h-5z" />
          <path fill="#b5aaff" d="M11 22h10v5h-2v2h-6v-2h-2zM5 23h3v3H5zm19 0h3v3h-3z" />
          <path fill="white" d="M11 22h9v4h-2v1h-5v-1h-2zM5 23h2v2H5zm19 0h2v2h-2z" />
          <path fill="#6556ce" d="M14 23h4v2h-4z" />
          <path fill="#78ffed" d="M14 30h4v1h-4zm1 1h2v1h-2z" />
        </>
      )}
    </svg>
  );
}
