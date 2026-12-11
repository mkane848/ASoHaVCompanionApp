import type { Ref, TextareaHTMLAttributes } from 'react';
import styles from './field.module.css';

/** TextInput's multi-line sibling (0.90.0, #243): the same box, a taller floor and vertical
 *  resize. For prose that should also read as glossary-linked text when not being edited, use
 *  ProseField instead. */
export function TextArea({ ref, className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea ref={ref} className={`${styles.input} ${styles.textarea} ${className ?? ''}`} {...props} />;
}
