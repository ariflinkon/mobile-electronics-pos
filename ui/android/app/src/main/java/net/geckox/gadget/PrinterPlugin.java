package net.geckox.gadget;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Paper: an A4 page through the print window of the phone, and a slip on a small Bluetooth printer. */
@CapacitorPlugin(name = "Printer", permissions = { @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT }) })
public class PrinterPlugin extends Plugin {

    /** The serial port every ESC/POS printer offers. */
    private static final UUID SERIAL = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ExecutorService line = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void print(PluginCall call) {
        String name = call.getString("name", "Memo");
        byte[] pdf = Base64.decode(call.getString("pdf", ""), Base64.DEFAULT);
        getActivity().runOnUiThread(() -> {
            PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            manager.print(name, new Page(name, pdf), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            call.resolve();
        });
    }

    @PluginMethod
    public void printers(PluginCall call) {
        if (allowed()) list(call);
        else requestPermissionForAlias("bluetooth", call, "mayList");
    }

    @PermissionCallback
    private void mayList(PluginCall call) {
        if (allowed()) list(call);
        else call.reject("Bluetooth-এর অনুমতি দিন।");
    }

    @PluginMethod
    public void send(PluginCall call) {
        if (allowed()) write(call);
        else requestPermissionForAlias("bluetooth", call, "maySend");
    }

    @PermissionCallback
    private void maySend(PluginCall call) {
        if (allowed()) write(call);
        else call.reject("Bluetooth-এর অনুমতি দিন।");
    }

    private boolean allowed() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || getPermissionState("bluetooth") == PermissionState.GRANTED;
    }

    private BluetoothAdapter radio() {
        BluetoothAdapter radio = ((BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE)).getAdapter();
        return radio != null && radio.isEnabled() ? radio : null;
    }

    @SuppressLint("MissingPermission")
    private void list(PluginCall call) {
        BluetoothAdapter radio = radio();
        if (radio == null) {
            call.reject("ফোনের Bluetooth চালু করুন।");
            return;
        }
        JSArray found = new JSArray();
        for (BluetoothDevice device : radio.getBondedDevices()) {
            found.put(new JSObject().put("name", device.getName() == null ? device.getAddress() : device.getName()).put("address", device.getAddress()));
        }
        call.resolve(new JSObject().put("printers", found));
    }

    @SuppressLint("MissingPermission")
    private void write(PluginCall call) {
        BluetoothAdapter radio = radio();
        String address = call.getString("address", "");
        if (radio == null || !BluetoothAdapter.checkBluetoothAddress(address)) {
            call.reject(radio == null ? "ফোনের Bluetooth চালু করুন।" : "সেটিংস থেকে প্রিন্টার বাছুন।");
            return;
        }
        byte[] bytes = Base64.decode(call.getString("bytes", ""), Base64.DEFAULT);
        line.execute(() -> {
            try (BluetoothSocket socket = radio.getRemoteDevice(address).createRfcommSocketToServiceRecord(SERIAL)) {
                socket.connect();
                OutputStream out = socket.getOutputStream();
                // The memory of these printers is small: a long slip goes in pieces.
                for (int at = 0; at < bytes.length; at += 1024) {
                    out.write(bytes, at, Math.min(1024, bytes.length - at));
                    out.flush();
                    Thread.sleep(25);
                }
                // The last lines are lost when the line is cut while it still prints.
                Thread.sleep(600);
                call.resolve();
            } catch (IOException e) {
                call.reject("প্রিন্টার সাড়া দেয়নি। চালু আছে কি না দেখুন।", e);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                call.reject("প্রিন্ট থেমে গেছে।", e);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        line.shutdown();
        super.handleOnDestroy();
    }

    /** A PDF that is ready, for the print window. */
    private static class Page extends PrintDocumentAdapter {

        private final String name;
        private final byte[] pdf;

        Page(String name, byte[] pdf) {
            this.name = name;
            this.pdf = pdf;
        }

        @Override
        public void onLayout(PrintAttributes before, PrintAttributes after, CancellationSignal cancel, LayoutResultCallback done, Bundle extras) {
            if (cancel.isCanceled()) done.onLayoutCancelled();
            else done.onLayoutFinished(new PrintDocumentInfo.Builder(name + ".pdf").setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), !after.equals(before));
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor to, CancellationSignal cancel, WriteResultCallback done) {
            try (FileOutputStream out = new FileOutputStream(to.getFileDescriptor())) {
                out.write(pdf);
                done.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
            } catch (IOException e) {
                done.onWriteFailed(e.getMessage());
            }
        }
    }
}
