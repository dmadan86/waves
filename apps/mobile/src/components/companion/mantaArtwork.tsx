/**
 * The owner's final Blue Manta artwork (docs/design/manta/waves-blue-manta.svg, 760 x 440),
 * ported path for path, gradient for gradient. The named parts that move take animated props
 * from MantaArt; everything else is static. Gradient ids carry `u` so two mantas on one
 * screen never share (and so never clash over) a gradient.
 */

import Reanimated from 'react-native-reanimated';
import {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

export const AnimatedG = Reanimated.createAnimatedComponent(G);
export const AnimatedEllipse = Reanimated.createAnimatedComponent(Ellipse);

type GAnim = Parameters<typeof AnimatedG>[0]['animatedProps'];
type EAnim = Parameters<typeof AnimatedEllipse>[0]['animatedProps'];

export interface MantaParts {
  manta: GAnim;
  tail: GAnim;
  finL: GAnim;
  finR: GAnim;
  eyeL: GAnim;
  eyeR: GAnim;
  shadow: EAnim;
  ripple: [EAnim, EAnim, EAnim];
}

export function MantaArtwork({ u, a, smile }: { u: string; a: MantaParts; smile: string }) {
  return (
    <>
      <Defs>
        <RadialGradient
          id={`${u}-bluePorcelain`}
          gradientUnits="userSpaceOnUse"
          cx="390"
          cy="155"
          r="335"
          fx="345"
          fy="134"
        >
          <Stop offset="0" stopColor="#79C4F8" />
          <Stop offset=".20" stopColor="#3B98EC" />
          <Stop offset=".43" stopColor="#0A66C2" />
          <Stop offset=".74" stopColor="#0757AD" />
          <Stop offset="1" stopColor="#063B7E" />
        </RadialGradient>
        <LinearGradient id={`${u}-bellyPorcelain`} x1="0" y1="0" x2=".18" y2="1">
          <Stop offset="0" stopColor="#E5F2FF" />
          <Stop offset=".43" stopColor="#ABD0EC" />
          <Stop offset="1" stopColor="#6D9BC5" />
        </LinearGradient>
        <LinearGradient id={`${u}-finRim`} x1="0" y1="0" x2=".36" y2="1">
          <Stop offset="0" stopColor="#C4E8FF" />
          <Stop offset=".5" stopColor="#7EBBEA" />
          <Stop offset="1" stopColor="#2D79B7" />
        </LinearGradient>
        <LinearGradient id={`${u}-tailPaint`} x1="0" y1="0" x2=".68" y2="1">
          <Stop offset="0" stopColor="#74B7F0" />
          <Stop offset=".4" stopColor="#0A66C2" />
          <Stop offset="1" stopColor="#064582" />
        </LinearGradient>
        <RadialGradient id={`${u}-eyePaint`} cx=".33" cy=".20" r=".82">
          <Stop offset="0" stopColor="#2A526C" />
          <Stop offset=".48" stopColor="#102C49" />
          <Stop offset="1" stopColor="#061425" />
        </RadialGradient>
        <RadialGradient id={`${u}-lobePaint`} cx=".32" cy=".14" r=".95">
          <Stop offset="0" stopColor="#69B9F6" />
          <Stop offset=".52" stopColor="#2482D5" />
          <Stop offset="1" stopColor="#074E9A" />
        </RadialGradient>
        <RadialGradient id={`${u}-studioGlint`} cx=".44" cy=".38" r=".62">
          <Stop offset="0" stopColor="#ECF8FF" stopOpacity=".48" />
          <Stop offset=".44" stopColor="#B6DCFF" stopOpacity=".23" />
          <Stop offset="1" stopColor="#A5D6FF" stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id={`${u}-edgeGlint`} x1="0" y1="0" x2="1" y2=".5">
          <Stop offset="0" stopColor="#C4E6FF" stopOpacity="0" />
          <Stop offset=".45" stopColor="#C4E6FF" stopOpacity=".82" />
          <Stop offset="1" stopColor="#90C4F0" stopOpacity="0" />
        </LinearGradient>
        <RadialGradient id={`${u}-shadowPaint`} cx=".5" cy=".5" r=".5">
          <Stop offset="0" stopColor="#124B8B" stopOpacity=".18" />
          <Stop offset=".6" stopColor="#124B8B" stopOpacity=".07" />
          <Stop offset="1" stopColor="#124B8B" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <G opacity=".80">
        <AnimatedEllipse
          cx="403"
          cy="385"
          rx="150"
          ry="23"
          fill={`url(#${u}-shadowPaint)`}
          animatedProps={a.shadow}
        />
        <G fill="none" stroke="#0A66C2" strokeWidth="2.2">
          <AnimatedEllipse
            cx="403"
            cy="380"
            rx="63"
            ry="12"
            opacity=".27"
            animatedProps={a.ripple[0]}
          />
          <AnimatedEllipse
            cx="403"
            cy="380"
            rx="101"
            ry="20"
            opacity=".16"
            animatedProps={a.ripple[1]}
          />
          <AnimatedEllipse
            cx="403"
            cy="380"
            rx="139"
            ry="27"
            opacity=".08"
            animatedProps={a.ripple[2]}
          />
        </G>
      </G>
      <AnimatedG strokeLinecap="round" strokeLinejoin="round" animatedProps={a.manta}>
        <AnimatedG animatedProps={a.tail}>
          <Path
            d="M397 192 C373 162 333 147 298 121 C284 110 277 95 279 81 C278 108 311 127 345 143 C363 152 385 164 408 187 Z"
            fill={`url(#${u}-tailPaint)`}
          />
          <Path
            d="M281 94 C286 116 329 135 353 149"
            fill="none"
            stroke="#9BD2FF"
            strokeOpacity=".55"
            strokeWidth="1.8"
          />
        </AnimatedG>
        <AnimatedG animatedProps={a.finL}>
          <Path
            d="M50 183 C127 207 207 248 335 291 C362 301 386 310 407 312 L385 333 C295 315 207 280 126 235 C89 215 65 197 50 183 Z"
            fill={`url(#${u}-bellyPorcelain)`}
          />
          <Path
            d="M50 183 C122 199 179 204 239 196 C295 188 323 160 377 160 C423 161 446 198 430 244 C417 285 393 307 370 308 C261 283 138 229 50 183 Z"
            fill={`url(#${u}-bluePorcelain)`}
          />
          <Path
            d="M62 189 C130 223 243 273 358 299"
            fill="none"
            stroke={`url(#${u}-edgeGlint)`}
            strokeWidth="2.6"
          />
          <Path
            d="M83 196 C162 213 228 216 297 196 C325 188 349 174 367 168 C363 194 332 224 271 242 C204 233 145 216 83 196 Z"
            fill={`url(#${u}-studioGlint)`}
            opacity=".55"
          />
        </AnimatedG>
        <AnimatedG animatedProps={a.finR}>
          <Path
            d="M448 224 C520 223 634 185 709 125 C676 216 606 294 503 325 C484 333 463 332 446 324 Z"
            fill={`url(#${u}-bellyPorcelain)`}
          />
          <Path
            d="M404 183 C447 179 468 191 505 205 C553 201 610 162 660 138 C682 127 698 123 709 125 C685 185 646 237 596 271 C548 304 505 318 462 314 C427 296 406 247 404 183 Z"
            fill={`url(#${u}-bluePorcelain)`}
          />
          <Path
            d="M708 126 C677 192 629 256 551 291"
            stroke={`url(#${u}-edgeGlint)`}
            strokeWidth="2.2"
            fill="none"
          />
          <Path
            d="M522 209 C586 185 628 153 691 132 C675 163 615 215 551 242 Z"
            fill={`url(#${u}-studioGlint)`}
            opacity=".28"
          />
        </AnimatedG>
        <G>
          <Path
            d="M310 217 C323 175 369 151 411 153 C462 155 514 189 536 231 C565 281 543 325 504 347 C469 367 419 367 382 350 C340 331 304 302 302 268 C301 249 305 232 310 217 Z"
            fill={`url(#${u}-bellyPorcelain)`}
          />
          <Path
            d="M301 223 C314 178 359 155 406 153 C453 151 492 180 517 210 C541 238 551 264 538 286 C520 314 486 330 447 332 C398 335 346 314 320 286 C303 268 297 247 301 223 Z"
            fill={`url(#${u}-bluePorcelain)`}
          />
          <Path
            d="M305 214 C336 166 396 145 451 179 C467 191 483 210 481 233 C458 218 419 221 382 229 C351 234 327 229 305 214 Z"
            fill={`url(#${u}-studioGlint)`}
            opacity=".87"
          />
          <Path
            d="M323 286 C352 317 404 333 447 332 C484 330 516 317 535 292"
            fill="none"
            stroke="#7DBAE9"
            strokeOpacity=".42"
            strokeWidth="2"
          />
        </G>
        <G>
          <Path
            d="M361 327 C351 329 343 342 346 358 C348 371 358 378 371 373 C388 367 394 356 388 342 C383 332 373 326 361 327 Z"
            fill={`url(#${u}-bellyPorcelain)`}
          />
          <Path
            d="M360 327 C349 332 345 345 350 356 C355 366 365 370 376 365 C390 358 390 344 381 335 C376 329 369 326 360 327 Z"
            fill={`url(#${u}-lobePaint)`}
          />
          <Path
            d="M354 344 C357 336 363 333 369 333"
            stroke="#B6DCFF"
            strokeWidth="2.5"
            strokeOpacity=".55"
            fill="none"
          />
        </G>
        <G>
          <Path
            d="M523 314 C533 310 546 316 551 327 C558 341 547 352 532 353 C518 355 509 344 510 330 C510 324 516 316 523 314 Z"
            fill={`url(#${u}-bellyPorcelain)`}
          />
          <Path
            d="M523 314 C534 311 545 318 549 328 C553 338 547 345 537 347 C524 350 514 339 515 330 C516 322 519 316 523 314 Z"
            fill={`url(#${u}-lobePaint)`}
          />
          <Path
            d="M525 319 C533 316 540 320 543 325"
            stroke="#B4E2FF"
            strokeWidth="2.2"
            strokeOpacity=".58"
            fill="none"
          />
        </G>
        <AnimatedG animatedProps={a.eyeL}>
          <Ellipse
            cx="405"
            cy="270"
            rx="19"
            ry="23"
            transform="rotate(12 405 270)"
            fill="#0753A0"
            opacity=".68"
          />
          <Ellipse
            cx="405"
            cy="268"
            rx="15.8"
            ry="20.6"
            transform="rotate(12 405 268)"
            fill={`url(#${u}-eyePaint)`}
          />
          <Ellipse
            cx="401"
            cy="259"
            rx="5.0"
            ry="6.1"
            transform="rotate(-18 401 259)"
            fill="#F5FCFF"
          />
          <Circle cx="410" cy="277" r="2.5" fill="#8AC2EF" />
        </AnimatedG>
        <AnimatedG animatedProps={a.eyeR}>
          <Ellipse
            cx="492"
            cy="256"
            rx="17.5"
            ry="22"
            transform="rotate(12 492 256)"
            fill="#0753A0"
            opacity=".68"
          />
          <Ellipse
            cx="492"
            cy="254"
            rx="14.8"
            ry="19.3"
            transform="rotate(12 492 254)"
            fill={`url(#${u}-eyePaint)`}
          />
          <Ellipse
            cx="488"
            cy="246"
            rx="4.6"
            ry="5.6"
            transform="rotate(-18 488 246)"
            fill="#F5FCFF"
          />
          <Circle cx="496" cy="263" r="2.3" fill="#8AC2EF" />
        </AnimatedG>
        <G transform={smile}>
          <Path
            d="M430 302 C444 315 462 312 474 298"
            fill="none"
            stroke="#02477B"
            strokeOpacity=".36"
            strokeWidth="6.4"
          />
          <Path
            d="M430 301 C444 313 462 311 474 297"
            fill="none"
            stroke="#0A2747"
            strokeWidth="3.7"
          />
          <Path
            d="M434 305 C448 314 460 309 467 303"
            fill="none"
            stroke="#A7D4F4"
            strokeOpacity=".30"
            strokeWidth="1.4"
          />
        </G>
      </AnimatedG>
    </>
  );
}
