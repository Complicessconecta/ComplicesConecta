package com.complicesconecta.app;

import android.Manifest;
import android.app.AlertDialog;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.os.Build;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.WindowManager;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;
import com.complicesconecta.app.BuildConfig;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {

    private static final int PERMISSIONS_REQUEST_CODE = 1240;
    private ScaleGestureDetector scaleGestureDetector;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        registerPlugin(ContentProtectionPlugin.class);

        // 1. REGLA DE SEGURIDAD RELEASE: Bloqueo de captura de pantalla y grabación de video
        // En Debug se deshabilitan las flags para permitir pruebas y desarrollo local.
        if (BuildConfig.DEBUG) {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        } else {
            getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            );
        }

        initApp();

        // 4.4 REGLA DE SEGURIDAD RELEASE: Detección y bloqueo por uso de VPN no permitido
        if (!BuildConfig.DEBUG && isVpnActive()) {
            showMandatoryBlockDialog(
                "Seguridad Obligatoria (Release)",
                "Se ha detectado el uso de una red VPN activa. Por políticas de seguridad y cumplimiento de la Ley Olimpia, no es posible proceder con la apertura de la APK mientras se utilice VPN. Desactiva la VPN e intentalo nuevamente."
            );
            return;
        }

        // 4. REGLA DE SEGURIDAD RELEASE: Verificación de flags y datos biométricos
        if (!BuildConfig.DEBUG) {
            checkBiometricRequirements();
        }

        // 2, 3, 1.1, 2.2, 3.3 Verificación de permisos obligatorios para apertura de la APK
        checkAndRequestPermissions();
    }

    private boolean isVpnActive() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Network activeNetwork = cm.getActiveNetwork();
                    if (activeNetwork != null) {
                        NetworkCapabilities caps = cm.getNetworkCapabilities(activeNetwork);
                        return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
                    }
                } else {
                    NetworkInfo vpnInfo = cm.getNetworkInfo(ConnectivityManager.TYPE_VPN);
                    return vpnInfo != null && vpnInfo.isConnected();
                }
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
        return false;
    }

    private void checkBiometricRequirements() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                android.hardware.biometrics.BiometricManager bm = (android.hardware.biometrics.BiometricManager) getSystemService(Context.BIOMETRIC_SERVICE);
                if (bm != null) {
                    int canAuth = bm.canAuthenticate();
                    if (canAuth == android.hardware.biometrics.BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) {
                        // Dispositivo sin hardware biométrico
                    }
                }
            } catch (Exception e) {
                e.printStackTrace();
            }
        }
    }

    private void initApp() {
        scaleGestureDetector = new ScaleGestureDetector(this, new ScaleListener());
    }

    private boolean checkAndRequestPermissions() {
        List<String> listPermissionsNeeded = new ArrayList<>();

        // 2. Localización obligatoria (2.2)
        String[] locationPermissions = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
        };
        for (String p : locationPermissions) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                listPermissionsNeeded.add(p);
            }
        }

        // Cámara y Micrófono (para biometría y autenticación)
        String[] cameraAudioPermissions = {
                Manifest.permission.CAMERA,
                Manifest.permission.RECORD_AUDIO
        };
        for (String p : cameraAudioPermissions) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                listPermissionsNeeded.add(p);
            }
        }

        // 3. Almacenamiento, lectura y escritura multimedia (3.3) / 1.1 Notificaciones
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                listPermissionsNeeded.add(Manifest.permission.POST_NOTIFICATIONS);
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                listPermissionsNeeded.add(Manifest.permission.READ_MEDIA_IMAGES);
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_VIDEO) != PackageManager.PERMISSION_GRANTED) {
                listPermissionsNeeded.add(Manifest.permission.READ_MEDIA_VIDEO);
            }
        } else {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                listPermissionsNeeded.add(Manifest.permission.READ_EXTERNAL_STORAGE);
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                listPermissionsNeeded.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
            }
        }

        if (!listPermissionsNeeded.isEmpty()) {
            ActivityCompat.requestPermissions(this, listPermissionsNeeded.toArray(new String[0]), PERMISSIONS_REQUEST_CODE);
            return false;
        }

        return true;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERMISSIONS_REQUEST_CODE) {
            boolean allPermissionsGranted = true;
            if (grantResults.length > 0) {
                for (int grantResult : grantResults) {
                    if (grantResult != PackageManager.PERMISSION_GRANTED) {
                        allPermissionsGranted = false;
                        break;
                    }
                }
            }

            // 5. REGLA ESTRICTA DE APERTURA: Si el usuario no acepta 1 o más condiciones en Release, NO se procede con la apertura
            if (!allPermissionsGranted) {
                if (!BuildConfig.DEBUG) {
                    showMandatoryBlockDialog(
                        "Condiciones Requeridas para Apertura",
                        "Para usar Complices Conecta en producción (Release), es obligatorio aceptar los permisos de Notificaciones (1.1), Localización (2.2) y Multimedia (3.3) por regulación legal. La aplicación se cerrará."
                    );
                } else {
                    // En Debug se deshabilitan las flags estrictas para desarrollo local
                    Toast.makeText(this, "Modo Debug: Se omitió la obligatoriedad de permisos para desarrollo.", Toast.LENGTH_SHORT).show();
                }
            }
        }
    }

    private void showMandatoryBlockDialog(String title, String message) {
        new AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setCancelable(false)
            .setPositiveButton("Cerrar Aplicación", (dialog, which) -> {
                finishAffinity();
                System.exit(0);
            })
            .show();
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        if (scaleGestureDetector != null) {
            scaleGestureDetector.onTouchEvent(event);
        }
        return super.onTouchEvent(event);
    }

    private class ScaleListener extends ScaleGestureDetector.SimpleOnScaleGestureListener {
        @Override
        public boolean onScale(ScaleGestureDetector detector) {
            return true;
        }
    }
}
