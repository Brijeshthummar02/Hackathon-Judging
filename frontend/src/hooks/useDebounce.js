import { useState, useEffect, useRef } from 'react';

/**
 * useDebounce - Debounce a value with a configurable delay
 * @param {any} value - The value to debounce
 * @param {number} delay - Delay in ms (default 300)
 * @returns {any} The debounced value
 */
export function useDebounce(value, delay = 300) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}

/**
 * useDebouncedCallback - Debounce a callback function
 * @param {function} callback - The function to debounce
 * @param {number} delay - Delay in ms
 * @returns {function} Debounced function
 */
export function useDebouncedCallback(callback, delay = 300) {
  const timerRef = useRef(null);
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  return (...args) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => callbackRef.current(...args), delay);
  };
}

export default useDebounce;
