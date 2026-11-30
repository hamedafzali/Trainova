// Scanning a package's barcode with the camera, shown inline in the food sheet (a second modal on top of the sheet
// misbehaves on iOS). Only EAN/UPC codes are read; the first valid one is handed over once, then the camera closes.

import { useRef } from "react";
import { Linking, View } from "react-native";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { BARCODE_RE } from "@/lib/nutritionActions";
import { Button, Card, Txt } from "~/ui/kit";
import { radius, usePalette } from "~/ui/theme";

export function BarcodeCamera({ onCode, onCancel }: { onCode: (code: string) => void; onCancel: () => void }) {
  const p = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  // onBarcodeScanned fires for every frame that has the code: hand it over only once.
  const handled = useRef(false);

  const onScanned = ({ data }: BarcodeScanningResult) => {
    const code = data.replace(/\D/g, "");
    if (handled.current || !BARCODE_RE.test(code)) return;
    handled.current = true;
    onCode(code);
  };

  if (!permission) return null;
  if (!permission.granted)
    return (
      <Card style={{ gap: 12 }}>
        <Txt v="h3">Scan a barcode</Txt>
        <Txt v="bodySm">
          {permission.canAskAgain
            ? "Trainova needs the camera to read the barcode on a package. The picture stays on your phone."
            : "Camera access is off for Trainova. Turn it on in Settings, or type the barcode instead."}
        </Txt>
        {permission.canAskAgain ? (
          <Button label="Allow camera" onPress={() => void requestPermission()} />
        ) : (
          <Button label="Open Settings" onPress={() => void Linking.openSettings()} />
        )}
        <Button variant="ghost" small label="Type it instead" onPress={onCancel} />
      </Card>
    );

  return (
    <View style={{ gap: 8 }}>
      <View style={{ height: 240, borderRadius: radius.card, overflow: "hidden", backgroundColor: p.well }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
          onBarcodeScanned={onScanned}
        />
      </View>
      <Txt v="meta">Hold the barcode inside the frame.</Txt>
      <Button variant="ghost" small label="Cancel" onPress={onCancel} />
    </View>
  );
}
