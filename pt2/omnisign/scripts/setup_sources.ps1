param(
    [string]$ProjectRoot = "C:\Users\shaib\OneDrive\Desktop\archcbit\pt2\omnisign",
    [string]$PythonExe = "C:/Users/shaib/AppData/Local/Programs/Python/Python312/python.exe",
    [switch]$SkipModelExport
)

$ErrorActionPreference = "Stop"

$tempPath = Join-Path $ProjectRoot "temp"
$modelPath = Join-Path $ProjectRoot "agent1_gesture\model"
$agent3DataPath = Join-Path $ProjectRoot "agent3_signer\data"
$frontendAvatarPath = Join-Path $ProjectRoot "frontend\public\avatar"

New-Item -ItemType Directory -Path $tempPath -Force | Out-Null
New-Item -ItemType Directory -Path $modelPath -Force | Out-Null
New-Item -ItemType Directory -Path $agent3DataPath -Force | Out-Null
New-Item -ItemType Directory -Path $frontendAvatarPath -Force | Out-Null

Push-Location $tempPath
try {
    if (-not (Test-Path "Real-Time-ISL-Translation")) {
        git clone https://github.com/aju22/Real-Time-ISL-Translation
    }

    if (-not (Test-Path "signlanguageavatar")) {
        git clone https://github.com/luisalvesmartins/signlanguageavatar
    }

    Push-Location "Real-Time-ISL-Translation"
    try {
        if (Test-Path "keypoint_data") {
            $labels = Get-ChildItem -Path "keypoint_data" -Directory | Sort-Object Name | Select-Object -ExpandProperty Name
            $labels | ConvertTo-Json | Set-Content -Path "class_labels.json" -Encoding UTF8
        }

        if (Test-Path "class_labels.json") {
            Copy-Item "class_labels.json" (Join-Path $modelPath "class_labels.json") -Force
        }

        if (-not $SkipModelExport) {
            & $PythonExe -m pip install tensorflow tf2onnx tf_keras

            $inline = @'
import tensorflow as tf
import tf2onnx
from pathlib import Path

model_path = Path("models/lstm_v3/isl_model.h5")
if not model_path.exists():
    raise FileNotFoundError(f"Missing model file: {model_path}")

model = tf.keras.models.load_model(model_path, compile=False)
spec = (tf.TensorSpec((None, 30, 150), tf.float32, name="input"),)
tf2onnx.convert.from_keras(model, input_signature=spec, opset=13, output_path="landmark_dnn.onnx")
print("Exported landmark_dnn.onnx")
'@

            $exportScriptPath = Join-Path $PWD "export_onnx_tmp.py"
            Set-Content -Path $exportScriptPath -Value $inline -Encoding UTF8

            $env:TF_USE_LEGACY_KERAS = "1"
            & $PythonExe $exportScriptPath
            Remove-Item Env:TF_USE_LEGACY_KERAS -ErrorAction SilentlyContinue
            Remove-Item $exportScriptPath -ErrorAction SilentlyContinue

            if (Test-Path "landmark_dnn.onnx") {
                Copy-Item "landmark_dnn.onnx" (Join-Path $modelPath "landmark_dnn.onnx") -Force
            }
        }
    }
    finally {
        Pop-Location
    }

    & $PythonExe -m pip install sign-language-translator

    Write-Host "Source setup complete."
    Write-Host "Manual step remaining: download ReadyPlayerMe signer.glb into $frontendAvatarPath"
}
finally {
    Pop-Location
}
