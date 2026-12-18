using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;

namespace Orkestra {
    public static class WindowsShell {
        private static readonly Guid AppModel = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");
        private const string AppId = "Nova.Panel";

        [StructLayout(LayoutKind.Sequential, Pack = 4)]
        private struct PropertyKey {
            public Guid Format;
            public uint Id;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct PropVariant {
            public ushort Type, Reserved1, Reserved2, Reserved3;
            public IntPtr Text, Padding;
        }

        [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IPropertyStore {
            void GetCount(out uint count);
            void GetAt(uint index, out PropertyKey key);
            void GetValue(ref PropertyKey key, out PropVariant value);
            void SetValue(ref PropertyKey key, ref PropVariant value);
            void Commit();
        }

        [DllImport("shell32.dll", PreserveSig = false)]
        private static extern void SHGetPropertyStoreForWindow(IntPtr window, ref Guid iid,
            [MarshalAs(UnmanagedType.Interface)] out IPropertyStore store);

        private delegate bool WindowCallback(IntPtr window, IntPtr parameter);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(WindowCallback callback, IntPtr parameter);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr window);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr window, StringBuilder title, int capacity);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr window, out int processId);

        public static void SetShortcutId(string path) {
            var clsid = new Guid("00021401-0000-0000-C000-000000000046");
            var link = Activator.CreateInstance(Type.GetTypeFromCLSID(clsid));
            try {
                var file = (IPersistFile)link;
                file.Load(path, 2); // STGM_READWRITE
                var store = (IPropertyStore)link;
                SetText(store, 5, AppId);
                store.Commit();
                file.Save(path, true);
            } finally {
                Marshal.FinalReleaseComObject(link);
            }
        }

        public static IntPtr[] FindPanelWindows() {
            var matches = new List<IntPtr>();
            var title = new StringBuilder(256);
            EnumWindows(delegate(IntPtr window, IntPtr parameter) {
                if (!IsWindowVisible(window) || GetWindowText(window, title, title.Capacity) == 0) return true;
                string text = title.ToString();
                if (text != "Nova · Personal AI Assistant" && text != "Nova" && !(text.StartsWith("(") && text.EndsWith(") Nova · Personal AI Assistant"))) return true;

                int processId;
                GetWindowThreadProcessId(window, out processId);
                try {
                    using (var process = Process.GetProcessById(processId)) {
                        if (process.ProcessName == "chrome") matches.Add(window);
                    }
                } catch (ArgumentException) { }
                catch (InvalidOperationException) { }
                catch (Win32Exception) { }
                return true;
            }, IntPtr.Zero);
            return matches.ToArray();
        }

        public static void SetWindowDetails(IntPtr window, string command, string icon) {
            var iid = typeof(IPropertyStore).GUID;
            IPropertyStore store;
            SHGetPropertyStoreForWindow(window, ref iid, out store);
            try {
                // Set relaunch properties before the ID notifies the taskbar.
                SetText(store, 2, command);
                SetText(store, 3, icon + ",0");
                SetText(store, 4, "Nova");
                SetText(store, 5, AppId);
            } finally {
                Marshal.ReleaseComObject(store);
            }
        }

        private static void SetText(IPropertyStore store, uint id, string text) {
            var key = new PropertyKey { Format = AppModel, Id = id };
            var value = new PropVariant { Type = 31, Text = Marshal.StringToCoTaskMemUni(text) }; // VT_LPWSTR
            try { store.SetValue(ref key, ref value); }
            finally { Marshal.FreeCoTaskMem(value.Text); }
        }
    }
}
