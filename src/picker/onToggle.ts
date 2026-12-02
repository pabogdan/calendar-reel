/**
 * A checkbox handler that saves through the saver. The box is read when it is clicked: the saver applies the change a
 * moment later, by which time React has put a controlled box back to its old value until the new state arrives.
 */
export function onToggle<P>(save: (change: (p: P) => P) => void, apply: (p: P, on: boolean) => P) {
  return (e: { target: { checked: boolean } }) => {
    const on = e.target.checked;
    save((p) => apply(p, on));
  };
}
