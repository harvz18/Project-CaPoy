import React from 'react'
import { GestureResponderEvent, Pressable, StyleSheet, View } from 'react-native'
import { Text } from './AppText'
import { neutralSelection } from '../theme/neumorphism'

export type SignaturePoint = { x: number; y: number }
export type SignatureStrokes = SignaturePoint[][]

type Props = {
  disabled?: boolean
  onChange: (strokes: SignatureStrokes) => void
  value?: SignatureStrokes
}

const pointFromEvent = (event: GestureResponderEvent, width: number, height: number): SignaturePoint => ({
  x: Math.max(0, Math.min(1, event.nativeEvent.locationX / Math.max(1, width))),
  y: Math.max(0, Math.min(1, event.nativeEvent.locationY / Math.max(1, height))),
})

// Touch move events are intentionally sampled sparingly so the pad stays
// responsive. Fill the gap between those samples when rendering so one swipe
// reads as a continuous pen stroke rather than a dotted trail.
const renderStrokePoints = (stroke: SignaturePoint[]) => stroke.flatMap((point, index) => {
  if (index === 0) return [point]

  const previous = stroke[index - 1]
  const distance = Math.hypot(point.x - previous.x, point.y - previous.y)
  const steps = Math.max(1, Math.ceil(distance / 0.004))

  return Array.from({ length: steps }, (_, stepIndex) => {
    const ratio = (stepIndex + 1) / steps
    return {
      x: previous.x + (point.x - previous.x) * ratio,
      y: previous.y + (point.y - previous.y) * ratio,
    }
  })
})

export const SignaturePad: React.FC<Props> = ({ disabled = false, onChange, value }) => {
  const [strokes, setStrokes] = React.useState<SignatureStrokes>(value ?? [])
  const strokesRef = React.useRef<SignatureStrokes>(value ?? [])
  const [size, setSize] = React.useState({ height: 148, width: 1 })
  const activeStroke = React.useRef<number | undefined>(undefined)

  React.useEffect(() => { strokesRef.current = value ?? []; setStrokes(value ?? []) }, [value])

  const update = (next: SignatureStrokes) => {
    strokesRef.current = next
    setStrokes(next)
    onChange(next)
  }
  const begin = (event: GestureResponderEvent) => {
    if (disabled) return
    const next = [...strokesRef.current, [pointFromEvent(event, size.width, size.height)]]
    activeStroke.current = next.length - 1
    update(next)
  }
  const move = (event: GestureResponderEvent) => {
    const index = activeStroke.current
    if (disabled || index === undefined) return
    const point = pointFromEvent(event, size.width, size.height)
    const current = strokesRef.current[index] ?? []
    const previous = current[current.length - 1]
    if (previous && Math.hypot(previous.x - point.x, previous.y - point.y) < 0.012) return
    const next = strokesRef.current.map((stroke, strokeIndex) => strokeIndex === index ? [...stroke, point] : stroke)
    update(next)
  }
  const end = () => { activeStroke.current = undefined }

  return <View style={styles.wrap}>
    <View
      accessibilityLabel="Draw your signature"
      accessibilityRole="image"
      onLayout={(event) => setSize(event.nativeEvent.layout)}
      onMoveShouldSetResponder={() => !disabled}
      onResponderGrant={begin}
      onResponderMove={move}
      onResponderRelease={end}
      onResponderTerminate={end}
      style={[styles.pad, disabled && styles.disabled]}
    >
      {strokes.flatMap((stroke, strokeIndex) => renderStrokePoints(stroke).map((point, pointIndex) => (
        <View key={`${strokeIndex}-${pointIndex}`} pointerEvents="none" style={[styles.dot, {
          left: `${point.x * 100}%`, top: `${point.y * 100}%`,
        }]} />
      )))}
      {!strokes.length ? <Text pointerEvents="none" style={styles.hint}>Draw your signature here</Text> : null}
    </View>
    <Pressable accessibilityRole="button" disabled={disabled || !strokes.length} onPress={() => update([])} style={({ pressed }) => [styles.clear, (disabled || !strokes.length) && styles.clearDisabled, pressed && styles.clearPressed]}>
      <Text style={styles.clearText}>Clear signature</Text>
    </Pressable>
  </View>
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  pad: { height: 148, overflow: 'hidden', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 16, backgroundColor: '#E2E7EA', boxShadow: neutralSelection.sunkenShadow },
  disabled: { opacity: 0.55 },
  dot: { position: 'absolute', width: 3.5, height: 3.5, marginLeft: -1.75, marginTop: -1.75, borderRadius: 2, backgroundColor: '#4E061A' },
  hint: { alignSelf: 'center', color: '#7B858C', fontSize: 13, marginTop: 64 },
  clear: { alignSelf: 'flex-end', minHeight: 32, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 16, backgroundColor: neutralSelection.surface, borderWidth: 1, borderColor: neutralSelection.edge, boxShadow: neutralSelection.raisedShadow },
  clearDisabled: { opacity: 0.45 }, clearPressed: { boxShadow: neutralSelection.sunkenShadow, transform: [{ scale: 0.97 }] }, clearText: { color: '#6B1E2E', fontSize: 12, fontWeight: '700' },
})
