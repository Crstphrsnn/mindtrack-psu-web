import React, { useEffect, useRef } from 'react';

// Native top-layer modal avoids transformed layout ancestors and traps focus.
// Parent owns visibility; Escape and backdrop clicks update the same state.
export default function CounselorNativeDialog({ onDismiss, children, ...props }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog {...props} ref={ref} onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => { if (event.target !== event.currentTarget) return; const r = event.currentTarget.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) onDismiss(); }}>
    {children}
  </dialog>;
}
