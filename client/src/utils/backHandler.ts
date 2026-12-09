type CloseCallback = () => void;

const modalCloseStack: Array<{ id: string; close: CloseCallback }> = [];

export function registerOpenModal(id: string, close: CloseCallback): () => void {
  modalCloseStack.push({ id, close });
  return () => {
    const idx = modalCloseStack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      modalCloseStack.splice(idx, 1);
    }
  };
}

export function closeTopModalIfAny(): boolean {
  const top = modalCloseStack[modalCloseStack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}
