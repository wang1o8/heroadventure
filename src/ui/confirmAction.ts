export function confirmAction(message: string, accept: () => void) {
  const box = document.createElement('dialog');
  box.className = 'hero-confirm';
  box.innerHTML = '<form method="dialog"><p></p><button value="cancel">Hủy</button><button value="yes">Xác nhận</button></form>';
  box.querySelector('p')!.textContent = message;
  box.setAttribute('aria-label', message);
  box.onkeydown = e => e.stopPropagation();
  box.onclose = () => {
    box.remove();
    if (box.returnValue === 'yes') accept();
  };
  document.body.append(box);
  box.showModal();
}
