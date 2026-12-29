'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

/** The home film behind its poster: nothing downloads until someone presses play. */
export function SayFilm() {
  const [on, setOn] = useState(false);
  const film = useRef<HTMLVideoElement>(null);

  // The play button is gone by now, so the keyboard moves on to the film's own controls.
  useEffect(() => {
    if (on) film.current?.focus();
  }, [on]);

  return (
    <div className="say-film">
      {on ? (
        <video
          ref={film}
          tabIndex={-1}
          src="/home/hero-film.mp4"
          autoPlay
          controls
          playsInline
          aria-label="The Waves film"
        >
          <track kind="captions" src="/home/hero-film.en.vtt" srcLang="en" label="English" />
        </video>
      ) : (
        <>
          <Image
            src="/home/hero-film.jpg"
            alt="Friends laughing over drinks at a table by the sea"
            fill
            sizes="(min-width: 1168px) 70rem, 100vw"
          />
          <button type="button" aria-label="Play the film" onClick={() => setOn(true)}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M8 5.5v13l11-6.500z" />
            </svg>
          </button>
          <span>Watch the film, 44 seconds</span>
        </>
      )}
    </div>
  );
}
