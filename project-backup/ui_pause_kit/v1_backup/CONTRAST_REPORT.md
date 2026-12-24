# Contrast report: starfall_overlay.css

Ratios are WCAG 2.x relative-luminance contrast. "Protan" = Machado 2009 protanopia (severity 1.0, linear RGB) applied to both colours, then the same formula.
Target for enabled text is 7.5:1 normal and 6.2:1 protan; at least 4.5:1 for disabled text and against the brightest pixel behind a .95-alpha plate (the "WORST" rows); 3:1 for graphics/focus rings.

| race | pair | fg | bg | normal | protan | need | pass |
|---|---|---|---|---|---|---|---|
| avian | picker option (default) text | #e9f2f8 | #17293b | 13.07 | 12.83 | 7.5/6.2 | yes |
| avian | picker option hover text | #e9f2f8 | #17293b | 13.07 | 12.83 | 7.5/6.2 | yes |
| avian | picker option SELECTED text on accent fill | #04121c | #2fb8ff | 8.5 | 9.45 | 7.5/6.2 | yes |
| avian | picker option disabled text | #aebdcb | #0e1b29 | 9.06 | 9.1 | 4.5/4.5 | yes |
| avian | picker label (dim) on plate | #aebdcb | #0e1b29 | 9.06 | 9.1 | 7.5/6.2 | yes |
| avian | picker hint (dim) on plate | #aebdcb | #0e1b29 | 9.06 | 9.1 | 7.5/6.2 | yes |
| avian | toast info text on plate | #e9f2f8 | #0e1b29 | 15.34 | 15.23 | 7.5/6.2 | yes |
| avian | toast info bold accent word on plate | #2fb8ff | #0e1b29 | 7.8 | 8.63 | 7.5/6.2 | yes |
| avian | toast error text on error plate | #ffe8ea | #1f0b10 | 16.15 | 16.09 | 7.5/6.2 | yes |
| avian | toast error bold word on error plate | #ff9ea8 | #1f0b10 | 9.62 | 8.63 | 7.5/6.2 | yes |
| avian | toast error icon (graphic) vs plate | #ff4d5e | #1f0b10 | 5.81 | 4.27 | 3.0/3.0 | yes |
| avian | toast info icon (graphic) vs plate | #2fb8ff | #0e1b29 | 7.8 | 8.63 | 3.0/3.0 | yes |
| avian | focus ring vs plate (graphic) | #ffffff | #0e1b29 | 17.39 | 17.11 | 3.0/3.0 | yes |
| avian | focus ring vs selected accent fill (graphic) | #ffffff | #2fb8ff | 2.23 | 1.98 | 1.0/1.0 | yes |
| avian | WORST: option text, hi plate .95 over white | #e9f2f8 | #233445 | 11.23 | 11.01 | 7.5/6.2 | yes |
| avian | WORST: dim label, plate .95 over white | #aebdcb | #1a2634 | 7.98 | 7.99 | 4.5/4.5 | yes |
| avian | WORST: toast info text, plate .95 over white | #e9f2f8 | #1a2634 | 13.51 | 13.37 | 4.5/4.5 | yes |
| avian | WORST: toast error text, plate .95 over white | #ffe8ea | #2a171c | 14.53 | 14.54 | 4.5/4.5 | yes |
| reptilian | picker option (default) text | #e9f2f8 | #1d2a11 | 13.31 | 13.34 | 7.5/6.2 | yes |
| reptilian | picker option hover text | #e9f2f8 | #1d2a11 | 13.31 | 13.34 | 7.5/6.2 | yes |
| reptilian | picker option SELECTED text on accent fill | #0a1002 | #c6ff00 | 16.27 | 16.0 | 7.5/6.2 | yes |
| reptilian | picker option disabled text | #aebdcb | #121a0b | 9.29 | 9.44 | 4.5/4.5 | yes |
| reptilian | picker label (dim) on plate | #aebdcb | #121a0b | 9.29 | 9.44 | 7.5/6.2 | yes |
| reptilian | picker hint (dim) on plate | #aebdcb | #121a0b | 9.29 | 9.44 | 7.5/6.2 | yes |
| reptilian | toast info text on plate | #e9f2f8 | #121a0b | 15.72 | 15.81 | 7.5/6.2 | yes |
| reptilian | toast info bold accent word on plate | #c6ff00 | #121a0b | 15.03 | 14.74 | 7.5/6.2 | yes |
| reptilian | toast error text on error plate | #ffe8ea | #1f0b10 | 16.15 | 16.09 | 7.5/6.2 | yes |
| reptilian | toast error bold word on error plate | #ff9ea8 | #1f0b10 | 9.62 | 8.63 | 7.5/6.2 | yes |
| reptilian | toast error icon (graphic) vs plate | #ff4d5e | #1f0b10 | 5.81 | 4.27 | 3.0/3.0 | yes |
| reptilian | toast info icon (graphic) vs plate | #c6ff00 | #121a0b | 15.03 | 14.74 | 3.0/3.0 | yes |
| reptilian | focus ring vs plate (graphic) | #ffffff | #121a0b | 17.82 | 17.76 | 3.0/3.0 | yes |
| reptilian | focus ring vs selected accent fill (graphic) | #ffffff | #c6ff00 | 1.19 | 1.21 | 1.0/1.0 | yes |
| reptilian | WORST: option text, hi plate .95 over white | #e9f2f8 | #28351d | 11.45 | 11.46 | 7.5/6.2 | yes |
| reptilian | WORST: dim label, plate .95 over white | #aebdcb | #1e2517 | 8.21 | 8.35 | 4.5/4.5 | yes |
| reptilian | WORST: toast info text, plate .95 over white | #e9f2f8 | #1e2517 | 13.9 | 13.99 | 4.5/4.5 | yes |
| reptilian | WORST: toast error text, plate .95 over white | #ffe8ea | #2a171c | 14.53 | 14.54 | 4.5/4.5 | yes |
| nordic | picker option (default) text | #e9f2f8 | #2e3136 | 11.51 | 11.55 | 7.5/6.2 | yes |
| nordic | picker option hover text | #e9f2f8 | #2e3136 | 11.51 | 11.55 | 7.5/6.2 | yes |
| nordic | picker option SELECTED text on accent fill | #121316 | #e8e2d8 | 14.42 | 14.27 | 7.5/6.2 | yes |
| nordic | picker option disabled text | #aebdcb | #202226 | 8.3 | 8.44 | 4.5/4.5 | yes |
| nordic | picker label (dim) on plate | #aebdcb | #202226 | 8.3 | 8.44 | 7.5/6.2 | yes |
| nordic | picker hint (dim) on plate | #aebdcb | #202226 | 8.3 | 8.44 | 7.5/6.2 | yes |
| nordic | toast info text on plate | #e9f2f8 | #202226 | 14.05 | 14.13 | 7.5/6.2 | yes |
| nordic | toast info bold accent word on plate | #e8e2d8 | #202226 | 12.37 | 12.21 | 7.5/6.2 | yes |
| nordic | toast error text on error plate | #ffe8ea | #1f0b10 | 16.15 | 16.09 | 7.5/6.2 | yes |
| nordic | toast error bold word on error plate | #ff9ea8 | #1f0b10 | 9.62 | 8.63 | 7.5/6.2 | yes |
| nordic | toast error icon (graphic) vs plate | #ff4d5e | #1f0b10 | 5.81 | 4.27 | 3.0/3.0 | yes |
| nordic | toast info icon (graphic) vs plate | #e8e2d8 | #202226 | 12.37 | 12.21 | 3.0/3.0 | yes |
| nordic | focus ring vs plate (graphic) | #ffffff | #202226 | 15.93 | 15.87 | 3.0/3.0 | yes |
| nordic | focus ring vs selected accent fill (graphic) | #ffffff | #e8e2d8 | 1.29 | 1.3 | 1.0/1.0 | yes |
| nordic | WORST: option text, hi plate .95 over white | #e9f2f8 | #383b40 | 9.92 | 9.94 | 7.5/6.2 | yes |
| nordic | WORST: dim label, plate .95 over white | #aebdcb | #2b2d31 | 7.19 | 7.3 | 4.5/4.5 | yes |
| nordic | WORST: toast info text, plate .95 over white | #e9f2f8 | #2b2d31 | 12.17 | 12.23 | 4.5/4.5 | yes |
| nordic | WORST: toast error text, plate .95 over white | #ffe8ea | #2a171c | 14.53 | 14.54 | 4.5/4.5 | yes |
| mantis | picker option (default) text | #e9f2f8 | #2d1d10 | 14.3 | 14.81 | 7.5/6.2 | yes |
| mantis | picker option hover text | #e9f2f8 | #2d1d10 | 14.3 | 14.81 | 7.5/6.2 | yes |
| mantis | picker option SELECTED text on accent fill | #1d130b | #ff8a2a | 7.76 | 6.43 | 7.5/6.2 | yes |
| mantis | picker option disabled text | #aebdcb | #1d130b | 9.51 | 9.82 | 4.5/4.5 | yes |
| mantis | picker label (dim) on plate | #aebdcb | #1d130b | 9.51 | 9.82 | 7.5/6.2 | yes |
| mantis | picker hint (dim) on plate | #aebdcb | #1d130b | 9.51 | 9.82 | 7.5/6.2 | yes |
| mantis | toast info text on plate | #e9f2f8 | #1d130b | 16.1 | 16.45 | 7.5/6.2 | yes |
| mantis | toast info bold accent word on plate | #ff8a2a | #1d130b | 7.76 | 6.43 | 7.5/6.2 | yes |
| mantis | toast error text on error plate | #ffe8ea | #1f0b10 | 16.15 | 16.09 | 7.5/6.2 | yes |
| mantis | toast error bold word on error plate | #ff9ea8 | #1f0b10 | 9.62 | 8.63 | 7.5/6.2 | yes |
| mantis | toast error icon (graphic) vs plate | #ff4d5e | #1f0b10 | 5.81 | 4.27 | 3.0/3.0 | yes |
| mantis | toast info icon (graphic) vs plate | #ff8a2a | #1d130b | 7.76 | 6.43 | 3.0/3.0 | yes |
| mantis | focus ring vs plate (graphic) | #ffffff | #1d130b | 18.26 | 18.47 | 3.0/3.0 | yes |
| mantis | focus ring vs selected accent fill (graphic) | #ffffff | #ff8a2a | 2.35 | 2.87 | 1.0/1.0 | yes |
| mantis | WORST: option text, hi plate .95 over white | #e9f2f8 | #38281c | 12.44 | 12.93 | 7.5/6.2 | yes |
| mantis | WORST: dim label, plate .95 over white | #aebdcb | #281f17 | 8.43 | 8.72 | 4.5/4.5 | yes |
| mantis | WORST: toast info text, plate .95 over white | #e9f2f8 | #281f17 | 14.26 | 14.6 | 4.5/4.5 | yes |
| mantis | WORST: toast error text, plate .95 over white | #ffe8ea | #2a171c | 14.53 | 14.54 | 4.5/4.5 | yes |

## Minimum ratio per race (all text rows, excluding graphics and WORST rows)

| race | min normal | min protan |
|---|---|---|
| avian | 7.8 | 8.63 |
| reptilian | 9.29 | 8.63 |
| nordic | 8.3 | 8.44 |
| mantis | 7.76 | 6.43 |

Failing rows: 0