# HuntYourTrack Brand & Partner Logos Registry

This folder contains high-resolution, verified, transparent logos for partners, corporate opportunity providers, and accredited universities.

## Directory Structure
- `companies/`: Corporate employers, internship providers, and tech giants.
  - Examples: `google.svg`, `microsoft.svg`, `siemens.svg`, `ey.svg`, `ibm.svg`, `cisco.svg`, `aws.svg`, `vodafone.svg`.
- `universities/`: Academic course providers and accredited universities.
  - Examples: `harvard.svg`, `stanford.svg`, `mit.svg`, `delft.svg`, `yale.svg`, `cairo-university.svg`, `ain-shams.svg`.

## Logo Specifications
1. **Format:** SVG preferred (scalable, sharp, lightweight), or PNG with a 100% transparent background.
2. **Source resolution:** the record keeps the mark at the resolution it came from: `min 512 px` on the long edge. A mark whose only source is smaller than that is a favicon, and a favicon painted at card size is the blur this folder exists to avoid.
3. **Served size:** what ships to a page is sized for the slot it is drawn in, `192 px` on the long edge, with a 2x variant for DPR 2. A 512 px source downscaled to 192 is correct behaviour. The defect is the other direction: a source smaller than the slot it is drawn in, which the browser enlarges.
4. **Padding:** Square (1:1) or clean horizontal banner (16:9) with balanced margins.
5. **Source:** a press kit, or the provider's own brand resource page, is the best source when one exists. It is a preference and not the gate; see the rule below.
6. **Naming Convention:** Lowercase, kebab-case (e.g., `siemens-energy.svg`, `deeplearning-ai.svg`).

## When a mark may be drawn
No record, no mark. A mark is drawn if its source is named, or if its content has been checked
against the institution by eye and recorded with the date and who checked it. A mark whose source
nobody can name and whose content nobody has checked is not drawn.

A name that merely looks like the institution's is not an identification. A file that turns out to
be another organisation's mark, a photograph, a badge or a wall of partner logos is deleted, and the
row that pointed at it loses the address in the same change: an address left behind draws the
deleted file over the network, and a manifest key left behind puts it back at the next seed.
