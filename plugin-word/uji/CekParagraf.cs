using System;
using Microsoft.Office.Interop.Word;

namespace CekParagraf
{
    class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            Application app = (Application)System.Runtime.InteropServices.Marshal.GetActiveObject("Word.Application");
            Document doc = app.ActiveDocument;
            Console.WriteLine("Doc: " + doc.Name + ", Paragraf: " + doc.Paragraphs.Count);
            for (int i = 1; i <= doc.Paragraphs.Count; i++)
            {
                Paragraph p = doc.Paragraphs[i];
                string t = p.Range.Text.Trim();
                Console.WriteLine("P" + i + " [Page " + p.Range.get_Information(WdInformation.wdActiveEndPageNumber) + "]: " + t);
            }
        }
    }
}
