// React Native 0.88 removed InteractionManager. Same call shape, so call sites
// only change their import: run the task once the current frame has painted.
export const InteractionManager = {
  runAfterInteractions(task: () => void): { cancel: () => void } {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(task, 0);
    });
    return {
      cancel: () => {
        cancelAnimationFrame(raf);
        if (timer !== undefined) clearTimeout(timer);
      },
    };
  },
};
