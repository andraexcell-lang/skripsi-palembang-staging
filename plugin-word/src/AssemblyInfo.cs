using System.Reflection;

// Versi assembly — mscoree/Office membaca metadata ini saat aktivasi COM
// (nilai default tanpa atribut = 0.0.0.0; WER Office melaporkan bucket
// OFFICE_MODULE_VERSION_MISMATCH saat crash add-in).
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
