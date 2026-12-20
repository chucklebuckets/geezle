// Temporary, self-contained tutorial. No game state is read or changed.
const openButton = document.querySelector<HTMLButtonElement>('#tutorial-open')!;
const tutorial = document.querySelector<HTMLDialogElement>('#tutorial')!;

openButton.addEventListener('click', () => {
  if (!tutorial.open) tutorial.showModal();
});

tutorial.addEventListener('close', () => openButton.focus());

export {};
