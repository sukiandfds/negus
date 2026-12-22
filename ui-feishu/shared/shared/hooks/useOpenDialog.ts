import { useEffect, useRef } from "react";

// For a dialog that exists only while it is shown.
export const useOpenDialog = () => {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return dialog;
};
