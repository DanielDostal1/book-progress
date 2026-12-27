import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const icons = {
  plus: <path d="M5 12h14M12 5v14" />,
  edit: <path d="M4 16 16 4q2-2 4 0t0 4L8 20l-5 1zm10-10 4 4" />,
  check: <path d="m4 12 5 5L20 6" />,
  prev: <path d="m15 6-6 6 6 6" />,
  next: <path d="m9 6 6 6-6 6" />,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>
};

export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}

export function Tool({ label, icon, onClick }: { label: string; icon: keyof typeof icons; onClick: () => void }) {
  return <button type="button" className="tool" aria-label={label} title={label} onClick={onClick}>
    <Icon name={icon} />
  </button>;
}

type SheetProps = { title: string; children: ReactNode; error: string; close: () => void };

export function Sheet({ title, children, error, close }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, []);

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    dialog.current?.scrollTo(0, 0);
  }, [title]);

  return <dialog ref={dialog} onCancel={close} aria-labelledby="heading" onClick={event => {
    if (event.target !== event.currentTarget) return;
    const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
  }}>
    <div className="between sheet-heading">
      <h2 tabIndex={-1} ref={heading} id="heading">{title}</h2>
      <button className="tool" aria-label="Close" onClick={close}>✕</button>
    </div>
    {children}
    <p role="alert" id="notice">{error}</p>
  </dialog>;
}
