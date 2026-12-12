import type { InputHTMLAttributes, Ref } from 'react';
import styles from './field.module.css';

/** Accepts `ref` as a plain prop (React 19 — see the vercel-composition-patterns skill's
 *  react19-no-forwardref rule), the same as a bare `<input>` would. Form fields drive it as a
 *  controlled input (TanStack Form's `field.state.value`/`field.handleChange`). */
export function TextInput({ ref, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={`${styles.input} ${className ?? ''}`} {...props} />;
}
