# Deployment Scenarios Configuration

This file explains how to add and modify deployment zone scenarios in `deployment-scenarios.json`.

## File Structure

```json
{
  "scenarios": [ /* array of 2-player scenarios */ ]
}
```

**Note:** This configuration is for 2-player games only.

## Scenario Format

Each scenario has the following structure:

```json
{
  "id": "unique-identifier",
  "title": "Display Name",
  "description": "Description shown to players",
  "shape": "rect|round|mixed",
  "isSplit": false,
  "comment": "Optional: notes about the scenario",
  "variants": [
    {
      "zones": [ /* zone definitions */ ]
    }
  ]
}
```

### Fields:

- **id**: Unique identifier (lowercase-with-dashes)
- **title**: Display name shown in UI
- **description**: Brief description of the deployment pattern
- **shape**: Filter category - `"rect"` (angular), `"round"` (curved), or `"mixed"`
- **isSplit**: `true` if player has multiple separate zones, `false` if single contiguous area
- **variants**: Array of different layouts (one is randomly chosen). Use variants for flipped/mirrored versions
- **comment**: Optional notes (not shown to players)

## Zone Types

### Rectangle
```json
{
  "player": 0,
  "type": "rect",
  "x": 0,
  "y": 0,
  "w": 24,
  "h": 12
}
```
- **x, y**: Top-left corner position (inches)
- **w, h**: Width and height (inches)

### Semicircle
```json
{
  "player": 0,
  "type": "semicircle",
  "cx": 36,
  "cy": 0,
  "r": 12,
  "edge": "top"
}
```
- **cx, cy**: Center point (inches)
- **r**: Radius (inches)
- **edge**: Which edge it touches - `"top"`, `"bottom"`, `"left"`, or `"right"`

### Quarter Circle
```json
{
  "player": 0,
  "type": "quartercircle",
  "cx": 0,
  "cy": 0,
  "r": 12,
  "corner": "tl"
}
```
- **cx, cy**: Center point (corner position, inches)
- **r**: Radius (inches)
- **corner**: Which corner - `"tl"` (top-left), `"tr"` (top-right), `"br"` (bottom-right), `"bl"` (bottom-left)

### Polygon (Triangles, Parallelograms, etc.)
```json
{
  "player": 0,
  "type": "poly",
  "points": [
    {"x": 0, "y": 0},
    {"x": 24, "y": 24},
    {"x": 0, "y": 48}
  ]
}
```
- **points**: Array of corner points defining the polygon (inches)
- Points are connected in order, automatically closed

## Important Rules

1. **Grid Multiples**: All coordinates must be multiples of 6 inches (0, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72)
2. **Battlefield Size**: 72" × 48" (width × height)
3. **Distance**: Opposing player zones must be 18"–24" apart
4. **Minimum Area**: Each player needs at least 430 square inches total
5. **Equal Area**: Both/all players must have equal total deployment area
6. **Edge Connection**: All zones must touch at least one battlefield edge (no floating islands)

## Examples

### Simple Rectangle Deployment
```json
{
  "id": "my-simple-deployment",
  "title": "My Simple Deployment",
  "description": "Two rectangles on opposite edges",
  "shape": "rect",
  "isSplit": false,
  "variants": [
    {
      "zones": [
        { "player": 0, "type": "rect", "x": 0, "y": 0, "w": 72, "h": 12 },
        { "player": 1, "type": "rect", "x": 0, "y": 36, "w": 72, "h": 12 }
      ]
    }
  ]
}
```

### Multi-part Deployment with Variants
```json
{
  "id": "corner-split",
  "title": "Corner Split",
  "description": "One zone in each of two corners",
  "shape": "rect",
  "isSplit": true,
  "variants": [
    {
      "zones": [
        { "player": 0, "type": "rect", "x": 0, "y": 0, "w": 24, "h": 12 },
        { "player": 0, "type": "rect", "x": 48, "y": 36, "w": 24, "h": 12 },
        { "player": 1, "type": "rect", "x": 48, "y": 0, "w": 24, "h": 12 },
        { "player": 1, "type": "rect", "x": 0, "y": 36, "w": 24, "h": 12 }
      ]
    },
    {
      "zones": [
        { "player": 0, "type": "rect", "x": 48, "y": 0, "w": 24, "h": 12 },
        { "player": 0, "type": "rect", "x": 0, "y": 36, "w": 24, "h": 12 },
        { "player": 1, "type": "rect", "x": 0, "y": 0, "w": 24, "h": 12 },
        { "player": 1, "type": "rect", "x": 48, "y": 36, "w": 24, "h": 12 }
      ]
    }
  ]
}
```

### Mixed Shapes
```json
{
  "id": "mixed-example",
  "title": "Rectangle + Circle",
  "description": "Combining different zone types",
  "shape": "mixed",
  "isSplit": true,
  "variants": [
    {
      "zones": [
        { "player": 0, "type": "rect", "x": 0, "y": 0, "w": 24, "h": 12 },
        { "player": 0, "type": "semicircle", "cx": 0, "cy": 36, "r": 12, "edge": "left" },
        { "player": 1, "type": "rect", "x": 48, "y": 36, "w": 24, "h": 12 },
        { "player": 1, "type": "semicircle", "cx": 72, "cy": 12, "r": 12, "edge": "right" }
      ]
    }
  ]
}
```

## Tips

- Use `variants` for mirrored/flipped versions of the same layout
- Test your scenarios in the app - invalid layouts (wrong distance, unequal area) won't appear
- Start with existing scenarios and modify them
- Use comments to document complex polygon coordinates
- Keep descriptions concise (< 80 characters)

## Area Calculation Reference

- **Rectangle**: width × height
- **Semicircle**: 0.5 × π × radius²
- **Quarter Circle**: 0.25 × π × radius²
- **Triangle**: base × height ÷ 2
- **Polygon**: Use online calculator or the app will validate it

Common sizes:
- 72" × 12" rect = 864 sq in
- 24" × 24" rect = 576 sq in
- R=24" semicircle = 905 sq in
- R=12" semicircle = 226 sq in
- 48" × 24" triangle = 576 sq in
